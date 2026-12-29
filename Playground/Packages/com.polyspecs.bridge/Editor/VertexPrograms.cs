using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal static partial class KernelCompiler
    {
        internal static JObject VertexProgram(Shader shader)
        {
            string asset=AssetDatabase.GetAssetPath(shader);
            string path=LocalPath(asset)??throw new NotSupportedException("Shader source must belong to this project or one of its packages.");
            string root=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(asset)?.resolvedPath??Application.dataPath;
            int budget=8*1024*1024;
            string source=Expand(path,root,new HashSet<string>(StringComparer.Ordinal),ref budget,true,vertexProgram:true);
            source=Regex.Replace(Comments.Replace(source,""),
                @"(#[ \t]*pragma\s+(?:shader_feature|multi_compile)(?:_local)?)_(?:vertex|fragment)\b","$1");
            var states=TextureStates(source,true);
            var blocks=TextureBlock.Matches(source).Cast<Match>().ToArray();
            string shared=string.Join("\n",blocks.Where(b=>b.Groups[2].Value=="INCLUDE").Select(b=>b.Groups[3].Value));
            string[] entries=blocks.Where(b=>b.Groups[2].Value=="PROGRAM").Select(b=>b.Groups[3].Value).ToArray();
            if(entries.Length==0||entries.Length!=shader.passCount||states.Length!=entries.Length)
                throw new NotSupportedException("Expected one program per active procedural shader pass.");
            var kernels=new JObject();
            var compiler=CompilerKey();
            var temp=Path.Combine(Path.GetTempPath(),"polyvertex-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            try{
                for(int index=0;index<entries.Length;index++){
                    var choices=new JObject();
                    string body=entries[index],code=shared+"\n"+body;
                    Match vertex=TextureVertex.Match(body),fragment=TextureFragment.Match(body);
                    if(!vertex.Success||!fragment.Success||Regex.IsMatch(code,@"#\s*pragma\s+(?:geometry|hull|domain)\b"))
                        throw new NotSupportedException("Use one vertex and fragment entry point per pass.");
                    string kernel=VertexExpansion.Build(LinePragmas.Replace(code,""),
                        vertex.Groups[1].Value,fragment.Groups[1].Value,out var texture);
                    var variants=Permutations(code,out var keywords);
                    foreach(var keys in variants){
                        string program=PlatformDefines()+Defines(keys)+kernel;
                        choices[KeywordKey(keys)]=CompileTargets(program,"PolyExpand",temp,compiler);
                    }
                    var pass=new JObject{{"name","Pass"+index},{"threads",new JArray(64,1,1)},
                        {"keywords",new JArray(keywords)},{"variants",choices},{"states",states[index]}};
                    if(texture!=null)pass["texture"]=texture;
                    kernels[index.ToString()]=pass;
                }
            }finally{
                if(Directory.Exists(temp))Directory.Delete(temp,true);
            }
            return new JObject{{"name",shader.name},{"kernels",kernels},{"keywords",new JArray()},
                {"keywordInfo",AssetCompiler.ShaderKeywords(shader.keywordSpace)},{"enabled",new JArray()}};
        }
    }

    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<Shader,JObject> drawPrograms=new Dictionary<Shader,JObject>();
        readonly HashSet<Shader> scannedPrograms=new HashSet<Shader>();

        // A procedural vertex function may also have _MainTex and Cull Off.
        // Leave standard full-screen programs on the renderer feature path.
        bool CaptureVertexProgram(Shader shader,string body,string path)
        {
            if(!scripts.UsesPrimitives||!shader)return false;
            if(!scannedPrograms.Add(shader))return drawPrograms.ContainsKey(shader);
            if(!Regex.IsMatch(body,@"\b(?:SV_VertexID|SV_InstanceID|UNITY_VERTEX_INPUT_INSTANCE_ID)\b",RegexOptions.IgnoreCase)
                  ||body.Contains("_BlitTexture")||body.Contains("GetFullScreenTriangleVertexPosition"))return false;
            try{
                var program=KernelCompiler.VertexProgram(shader);
                drawPrograms.Add(shader,program);
                return true;
            }catch(Exception e){
                report.Warn("PS503",path,shader.name+" cannot expand procedurally. "+e.GetBaseException().Message);
                return false;
            }
        }

        void CapturePrimitives()
        {
            foreach(var pair in standalonePasses){
                Material mat=pair.Key;
                if(!mat||!mat.shader||scannedPrograms.Contains(mat.shader))continue;
                string path=AssetDatabase.GetAssetPath(mat.shader);
                if(!path.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))continue;
                var file=new FileInfo(FileUtil.GetPhysicalPath(path));
                if(file.Exists&&file.Length<=1048576)
                    CaptureVertexProgram(mat.shader,File.ReadAllText(file.FullName),pair.Value.path);
            }
            foreach(string name in scripts.ShaderNames){
                var shader=Shader.Find(name);
                if(!shader||scannedPrograms.Contains(shader))continue;
                string path=AssetDatabase.GetAssetPath(shader);
                if(!path.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))continue;
                var file=new FileInfo(FileUtil.GetPhysicalPath(path));
                if(file.Exists&&file.Length<=1048576)
                    CaptureVertexProgram(shader,File.ReadAllText(file.FullName),path);
            }
            if(drawPrograms.Count==0){
                if(scripts.UsesDirectPrimitives)
                    report.Error("PS503","Graphics","No compatible vertex programs. Reference a material or use Shader.Find with a literal shader name.");
                return;
            }
            data["primitives"]=new JObject();
            scripts.IncludeVertexResources();
            data["immediateGL"]=true;
            report.Warn("PS504","Graphics","Procedural and indirect draws expand vertices on the native GPU and submit a transient mesh to a virtual camera. Use affine fragment colors and up to one modulated 2D texture. Check clipping, texture coordinates and frame time on the target device.");
        }

        void ExportVertexPrograms(JObject list)
        {
            foreach(var pair in drawPrograms.OrderBy(p=>p.Key.name,StringComparer.Ordinal)){
                string label="p"+list.Count;
                if(data["primitives"][pair.Key.name]!=null){
                    report.Error("PS503",pair.Key.name,"Multiple procedural shaders have the same name.");
                    continue;
                }
                data["primitives"][pair.Key.name]=label;
                list[label]=pair.Value;
                report.assets["compute/"+pair.Key.name+"/"+label]=Encoding.UTF8.GetByteCount(pair.Value.ToString(Newtonsoft.Json.Formatting.None));
            }
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesPrimitives {get;private set;}
        internal bool UsesDirectPrimitives {get;private set;}
        internal void IncludeVertexResources()
        {
            UsesImmediateGL=UsesCommands=UsesTargets=UsesValues=UsesMeshes=RenderHooks=UsesBuffers=UsesCompute=true;
        }
    }
}
