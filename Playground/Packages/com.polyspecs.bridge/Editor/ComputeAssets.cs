using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Diagnostics;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<ComputeShader,string> kernels=new Dictionary<ComputeShader,string>();
        readonly Dictionary<Texture,string> volumes=new Dictionary<Texture,string>();

        JToken VolumeReference(Texture image)
        {
            if(!volumes.TryGetValue(image,out string id)){
                id=":volume:asset:"+volumes.Count;
                volumes.Add(image,id);
            }
            return new JObject{{"$volume",id}};
        }

        // Volumes use mip-major storage on both backends. Unity exposes an
        // array layer as one NativeArray and a 3D mip as all its z slices.
        // A GPU readback preserves the asset's original readability contract.
        void ExportVolumes(JObject compute)
        {
            if(volumes.Count==0)return;
            long remaining=16*1024*1024;
            var items=new JObject();
            compute["volumes"]=items;
            foreach(var entry in volumes){
                var image=entry.Key;
                var array=image as Texture2DArray;
                var volume=image as Texture3D;
                int depth=array?array.depth:volume.depth;
                var format=array?array.format:volume.format;
                try{
                    if(image.width>4096||image.height>4096||depth>256)
                        throw new InvalidDataException("Texture width or height exceeds 4096, or depth exceeds 256.");
                    switch((int)format){
                        case 1:case 2:case 3:case 4:case 5:case 7:case 9:case 10:case 12:case 13:case 14:
                        case 15:case 16:case 17:case 18:case 19:case 20:case 22:case 26:case 27:
                        case 62:case 63:case 72:case 73:case 74:case 75:case 76:case 77:case 78:
                        case 79:case 80:case 81:case 82:break;
                        default:throw new NotSupportedException("Volume format "+format+" has no CPU decoder. Choose RGBA32, RGBAHalf or RGBAFloat.");
                    }
                    using var stream=new MemoryStream();
                    void Store(Unity.Collections.NativeArray<byte> bytes){
                        if(bytes.Length<1||bytes.Length>remaining)throw new InvalidDataException("Volume data is empty or exceeds the 16 MiB volume working set.");
                        remaining-=bytes.Length;
                        var block=bytes.ToArray();
                        stream.Write(block,0,block.Length);
                    }
                    for(int m=0;m<image.mipmapCount;m++){
                        int w=Math.Max(1,image.width>>m),h=Math.Max(1,image.height>>m);
                        int layers=array?depth:Math.Max(1,depth>>m);
                        long begin=stream.Length;
                        long expected=layers*(long)UnityEngine.Experimental.Rendering.GraphicsFormatUtility.ComputeMipmapSize(w,h,format);
                        if(expected<1||expected>remaining)
                            throw new InvalidDataException("Volume mip "+m+" is empty or exceeds the 16 MiB volume working set.");
                        if(image.isReadable){
                            if(array)for(int layer=0;layer<depth;layer++)Store(array.GetPixelData<byte>(m,layer));
                            else Store(volume.GetPixelData<byte>(m));
                        }else{
                            var request=UnityEngine.Rendering.AsyncGPUReadback.Request(image,m);
                            request.WaitForCompletion();
                            if(request.hasError||request.layerCount<1)
                                throw new InvalidOperationException("GPU readback failed. Enable Read/Write for this volume.");
                            for(int layer=0;layer<request.layerCount;layer++)Store(request.GetData<byte>(layer));
                        }
                        if(stream.Length-begin!=expected)
                            throw new InvalidDataException("Volume mip "+m+" ("+format+") returned "+(stream.Length-begin)+" bytes. Expected "+expected+" bytes for "+layers+" layers of "+w+" by "+h+". Enable Read/Write and reimport the volume.");
                    }
                    var raw=stream.ToArray();
                    using var compressed=new MemoryStream();
                    using(var zip=new System.IO.Compression.DeflateStream(compressed,System.IO.Compression.CompressionLevel.Optimal,true))
                        zip.Write(raw,0,raw.Length);
                    var bytes=compressed.Length<raw.Length?compressed.ToArray():raw;
                    var row=new JObject{
                        {"name",image.name},{"type",array?"Texture2DArray":"Texture3D"},
                        {"width",image.width},{"height",image.height},{"depth",depth},{"format",(int)format},
                        {"mips",image.mipmapCount},{"sRGB",image.isDataSRGB},{"readable",image.isReadable},
                        {"wrapU",(int)image.wrapModeU},{"wrapV",(int)image.wrapModeV},{"wrapW",(int)image.wrapModeW},
                        {"filter",(int)image.filterMode},{"anisoLevel",image.anisoLevel},{"mipMapBias",image.mipMapBias},
                        {"byteCount",raw.Length},{"data",Convert.ToBase64String(bytes)}};
                    if(array){
                        row["activeMipmapLimit"]=array.activeMipmapLimit;
                        row["ignoreMipmapLimit"]=array.ignoreMipmapLimit;
                        if(!string.IsNullOrEmpty(array.mipmapLimitGroup))row["mipmapLimitGroup"]=array.mipmapLimitGroup;
                    }
                    items[entry.Value]=row;
                    report.assets["volumes/"+image.name+"/"+entry.Value]=bytes.Length;
                }catch(Exception e){ report.Error("PS348",image.name,e.GetBaseException().Message); }
            }
        }

        JToken ComputeReference(ComputeShader shader)
        {
            if(!kernels.TryGetValue(shader,out var id)){
                id="k"+kernels.Count;
                kernels.Add(shader,id);
            }
            return new JObject{{"$compute",id}};
        }

        void FinishKernels()
        {
            if(!scripts.UsesCompute&&kernels.Count==0&&volumes.Count==0)return;
            var list=new JObject();
            data["compute"]=new JObject{{"shaders",list}};
            ExportVolumes((JObject)data["compute"]);
            if(kernels.Count==0&&textureKernels.Count==0&&drawPrograms.Count==0)return;
            if(!options.native){
                report.Error("PS346","Compute","Compute kernels require native modules. Enable native modules and build the Lens again.");
                return;
            }
            ExportTexturePrograms(list);
            ExportVertexPrograms(list);
            foreach(var item in kernels){
                try{
                    var value=KernelCompiler.Export(item.Key);
                    list[item.Value]=value;
                    report.assets["compute/"+item.Key.name+"/"+item.Value]=Encoding.UTF8.GetByteCount(value.ToString(Newtonsoft.Json.Formatting.None));
                }catch(Exception e){
                    report.Error("PS346",item.Key.name,e.GetBaseException().Message);
                }
            }
            report.Warn("PS347","Compute","Kernel dispatch targets Simulator Metal and an offscreen Vulkan queue on SPECS. Buffers and textures return synchronously. Budget 16 MiB per dispatch and check GPU availability before use.");
        }
    }

    // Compile the source that belongs to the referenced asset. Resolve includes
    // in Unity package space first. No shell, runtime file access or shader
    // source from a network request participates in this process.
    internal static partial class KernelCompiler
    {
        static readonly Regex Kernel=new Regex(@"^\s*#\s*pragma\s+kernel\s+(\w+)([^\r\n]*)",RegexOptions.Multiline);
        static readonly Regex Variants=new Regex(@"^\s*#\s*pragma\s+(?:multi_compile|shader_feature)(?:_local)?\s+([^\r\n]+)",RegexOptions.Multiline);
        static readonly Regex Include=new Regex(@"^[ \t]*#[ \t]*include(?:_with_pragmas)?[ \t]*[<""]([^>""\r\n]+)[>""][^\r\n]*",RegexOptions.Multiline);
        static readonly Regex Symbol=new Regex(@"^[A-Za-z_][A-Za-z0-9_]*(?:=[A-Za-z0-9_+.\-]+)?$");
        static readonly Regex Words=new Regex(@"\s+");
        static string[] Tokens(string line)=>Words.Split(line.Split(new[]{"//"},StringSplitOptions.None)[0].Trim())
            .Where(t=>t.Length>0).ToArray();
        static string Defines(IEnumerable<string> tokens)
        {
            var text=new StringBuilder();
            foreach(var token in tokens){
                if(token.Trim('_').Length==0)continue;
                if(!Symbol.IsMatch(token))throw new NotSupportedException("Invalid kernel definition "+token);
                text.Append("#define ").Append(token.Contains("=")?token.Replace('=',' '):token+" 1").Append('\n');
            }
            return text.ToString();
        }
        static string LocalPath(string path)
        {
            if(path.StartsWith("Packages/",StringComparison.Ordinal)){
                var pkg=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(path);
                if(pkg==null)return null;
                var prefix="Packages/"+pkg.name+"/";
                if(!path.StartsWith(prefix,StringComparison.Ordinal))return null;
                return In(pkg.resolvedPath,path.Substring(prefix.Length));
            }
            return path.StartsWith("Assets/",StringComparison.Ordinal)?In(Application.dataPath,path.Substring(7)):null;
        }
        static string In(string root,string path)
        {
            if(string.IsNullOrEmpty(root)||string.IsNullOrEmpty(path)||Path.IsPathRooted(path))return null;
            var p=Path.GetFullPath(Path.Combine(root,path));
            if(!p.StartsWith(Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar,StringComparison.Ordinal))return null;
            return File.Exists(p)?p:null;
        }
        static string Expand(string path,string root,HashSet<string> stack,ref int budget,bool customTexture=false,bool vertexProgram=false)
        {
            if(stack.Count>=32||!stack.Add(path))throw new NotSupportedException("Cyclic or deeply nested compute include "+Path.GetFileName(path));
            if(new FileInfo(path).Length>budget)throw new NotSupportedException("Expanded kernel source exceeds 8 MiB");
            var code=File.ReadAllText(path);
            int left=budget-code.Length;
            var includes=Path.Combine(EditorApplication.applicationContentsPath,"CGIncludes");
            var result=Include.Replace(code,m=>{
                var file=m.Groups[1].Value.Replace('\\','/');
                if(customTexture&&file is "UnityCustomRenderTexture.cginc" or "UnityCG.cginc")return "";
                // Procedural programs run in a generated compute entry point.
                // Its prelude owns the camera constants and transforms. Pulling
                // in the renderer's own camera buffers would bind incompatible
                // layouts. Other package and project includes expand normally.
                if(vertexProgram&&file is
                    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl" or
                    "Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl")
                    return "";
                var dependency=LocalPath(file);
                if(!Path.IsPathRooted(file)){
                    string absolute=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(path),file));
                    string Under(string folder)=>absolute.StartsWith(folder+Path.DirectorySeparatorChar,StringComparison.Ordinal)
                        ?In(folder,absolute.Substring(folder.Length+1)):null;
                    dependency??=Under(root)??Under(includes)??In(includes,file);
                }
                // A platform-specific branch may be absent on this host.
                // Defer its error to the preprocessor so inactive branches work.
                if(dependency==null)return "\n#error Missing Unity shader include "+Path.GetFileName(file)+"\n";
                string next=root;
                if(file.StartsWith("Packages/",StringComparison.Ordinal))
                    next=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(file)?.resolvedPath??root;
                else if(file.StartsWith("Assets/",StringComparison.Ordinal))next=Application.dataPath;
                return "\n"+Expand(dependency,next,stack,ref left,customTexture,vertexProgram)+"\n";
            });
            stack.Remove(path);
            budget=left;
            return result;
        }
        static string Argument(string text)
        {
            if(text.IndexOfAny(new[]{'"','\n','\r'})>=0)throw new InvalidDataException("Invalid shader compiler argument.");
            return "\""+text+"\"";
        }
        // Cache only successful compiles for the current editor domain. The
        // expanded source includes package and project includes, backend
        // defines, color space, variant keywords and Unity version.
        const int CacheCharacters=8*1024*1024;
        static readonly Dictionary<string,string> results=new Dictionary<string,string>();
        static readonly Queue<string> fifo=new Queue<string>();
        static int totalCharacters;

        static string Fingerprint(string file)
        {
            using var sha=System.Security.Cryptography.SHA256.Create();
            using var input=File.OpenRead(file);
            return Convert.ToBase64String(sha.ComputeHash(input));
        }
        // Unity ships DXC inside Unity.app. Both the fingerprint and the
        // compiler invocation must use the same Editor's library.
        internal static string DxcPath(string contents)
        {
            var frameworks=Path.Combine(contents,"Frameworks","libdxcompiler.dylib");
            return File.Exists(frameworks)?frameworks:Path.Combine(contents,"Tools","libdxcompiler.dylib");
        }

        static string CompilerKey()
        {
            var tool=Path.Combine(PackageRoot,"Native~","prebuilt","host","polycompute");
            var dxc=DxcPath(EditorApplication.applicationContentsPath);
            return File.Exists(tool)&&File.Exists(dxc)?Fingerprint(tool)+Fingerprint(dxc):"";
        }
        static JObject Compile(string code,string entry,string temp,string compiler)
        {
            var tool=Path.Combine(PackageRoot,"Native~","prebuilt","host","polycompute");
            var dxc=DxcPath(EditorApplication.applicationContentsPath);
            if(Application.platform!=RuntimePlatform.OSXEditor||!File.Exists(tool)||!File.Exists(dxc))
                throw new NotSupportedException("Compute export requires the macOS Unity editor with its DXC library and the PolySpecs compiler.");
            string key=compiler+Hash(Encoding.UTF8.GetBytes(entry+"\0"+code));
            if(results.TryGetValue(key,out string cached))return JObject.Parse(cached);
            var input=Path.Combine(temp,"kernel.hlsl");
            var output=Path.Combine(temp,"result");
            File.WriteAllText(input,code,new UTF8Encoding(false));
            var start=new ProcessStartInfo(tool,string.Join(" ",new[]{dxc,input,entry,output}.Select(Argument))){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,WorkingDirectory=temp
            };
            using var process=Process.Start(start);
            var errors=process.StandardError.ReadToEndAsync();
            if(!process.WaitForExit(30000)){
                process.Kill();process.WaitForExit();
                throw new TimeoutException("Shader compilation timed out for "+entry);
            }
            string details=errors.GetAwaiter().GetResult().Trim();
            if(process.ExitCode!=0)throw new NotSupportedException("Cannot compile "+entry+". "+
                details.Substring(0,Math.Min(1200,details.Length)));
            var meta=JObject.Parse(File.ReadAllText(output+".json"));
            meta["spirv"]=Convert.ToBase64String(File.ReadAllBytes(output+".spv"));
            meta["metal"]=Convert.ToBase64String(File.ReadAllBytes(output+".metal"));
            var json=meta.ToString(Newtonsoft.Json.Formatting.None);
            if(json.Length<=CacheCharacters){
                while(totalCharacters+json.Length>CacheCharacters||fifo.Count>=512){
                    string oldest=fifo.Dequeue();
                    totalCharacters-=results[oldest].Length;
                    results.Remove(oldest);
                }
                fifo.Enqueue(key);
                results.Add(key,json);
                totalCharacters+=json.Length;
            }
            return meta;
        }

        static string PlatformDefines()=>"#define UNITY_COMPILER_HLSL 1\n#define UNITY_REVERSED_Z 1\n#define SHADER_TARGET 50\n"+
            "#define UNITY_VERSION "+UnityVersion()+"\n"+
            (QualitySettings.activeColorSpace==ColorSpace.Gamma?"#define UNITY_COLORSPACE_GAMMA 1\n":"");

        static List<string[]> Permutations(string input,out SortedSet<string> keywords)
        {
            var variants=new List<string[]>{Array.Empty<string>()};
            keywords=new SortedSet<string>(StringComparer.Ordinal);
            foreach(Match row in Variants.Matches(input)){
                var words=Tokens(row.Groups[1].Value);
                if(words.Length==1)words=new[]{"_",words[0]};
                if(words.Length==0)continue;
                if((long)variants.Count*words.Length>64)throw new NotSupportedException("Reduce compute keyword combinations to 64 per kernel.");
                foreach(var word in words)if(word.Trim('_').Length!=0)keywords.Add(word);
                variants=variants.SelectMany(prev=>words.Select(k=>k.Trim('_').Length==0?prev:prev.Append(k).ToArray())).ToList();
            }
            return variants;
        }

        static string KeywordKey(IEnumerable<string> keys)=>string.Join(" ",keys.OrderBy(k=>k,StringComparer.Ordinal));

        static JObject CompileTargets(string source,string name,string temp,string compiler)
        {
            var meta=Compile("#define SHADER_API_VULKAN 1\n"+source,name,temp,compiler);
            var mac=Compile("#define SHADER_API_METAL 1\n"+source,name,temp,compiler);
            // Each target retains its own reflected slots and thread layout.
            meta.Remove("metal");mac.Remove("spirv");
            return new JObject{{"metal",mac},{"vulkan",meta}};
        }

        internal static JObject Export(ComputeShader shader)
        {
            string asset=AssetDatabase.GetAssetPath(shader);
            string path=LocalPath(asset)??throw new NotSupportedException("Compute shader source is unavailable for "+shader.name);
            string root=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(asset)?.resolvedPath??Application.dataPath;
            string input=File.ReadAllText(path);
            int budget=8*1024*1024;
            string code=Expand(path,root,new HashSet<string>(StringComparer.Ordinal),ref budget);
            var variants=Permutations(input,out var keywords);
            var kernels=new JObject();
            var compiler=CompilerKey();
            var temp=Path.Combine(Path.GetTempPath(),"polycompute-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            try{
                foreach(Match row in Kernel.Matches(input)){
                    string name=row.Groups[1].Value;
                    if(!shader.HasKernel(name))continue;
                    int index=shader.FindKernel(name);
                    shader.GetKernelThreadGroupSizes(index,out var x,out var y,out var z);
                    var choices=new JObject();
                    string preamble=PlatformDefines()+
                        Defines(Tokens(row.Groups[2].Value));
                    foreach(var keys in variants){
                        string source=preamble+Defines(keys)+code;
                        var pair=CompileTargets(source,name,temp,compiler);
                        if(SystemInfo.graphicsDeviceType==UnityEngine.Rendering.GraphicsDeviceType.Metal&&
                            !pair["metal"]["threads"].Values<uint>().SequenceEqual(new[]{x,y,z}))
                            throw new InvalidDataException("Unity and Metal disagree on the thread group size for "+name);
                        choices[KeywordKey(keys)]=pair;
                    }
                    kernels[index.ToString()]=new JObject{{"name",name},{"threads",new JArray(x,y,z)},{"variants",choices}};
                }
            }finally{
                if(Directory.Exists(temp))Directory.Delete(temp,true);
            }
            if(kernels.Count==0)throw new NotSupportedException("No supported compute kernels in "+shader.name);
            return new JObject{{"name",shader.name},{"kernels",kernels},{"keywords",new JArray(keywords)},
                {"keywordInfo",AssetCompiler.ShaderKeywords(shader.keywordSpace)},{"enabled",new JArray(shader.shaderKeywords)}};
        }
        static int UnityVersion()
        {
            var parts=Application.unityVersion.Split('.');
            return 100*int.Parse(parts[0])+10*int.Parse(parts[1])+int.Parse(new string(parts[2].TakeWhile(char.IsDigit).ToArray()));
        }
    }
}
