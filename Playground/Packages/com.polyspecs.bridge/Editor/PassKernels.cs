using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal readonly SortedSet<string> ShaderNames=new SortedSet<string>(StringComparer.Ordinal);
        readonly HashSet<System.Reflection.FieldInfo> shaderFields=new HashSet<System.Reflection.FieldInfo>();

        // Retain every literal that the declaring initializer can assign
        // to a shader lookup. Do not execute package initializers or read
        // mutable Editor state while compiling a player.
        void ShaderLookup(Instruction source)
        {
            if(source.code=="ldstr"&&source.operand is string literal)ShaderNames.Add(literal);
            if(source.code!="ldsfld"||source.operand is not System.Reflection.FieldInfo field||
                field.FieldType!=typeof(string)||!shaderFields.Add(field)||
                field.DeclaringType?.TypeInitializer is not System.Reflection.ConstructorInfo init||
                !Compiles(field.DeclaringType)||ManagedBody(init) is not System.Reflection.MethodBody body)return;
            var il=Read(init,body);
            for(int i=1;i<il.Count;i++){
                if(il[i].code!="stsfld"||!field.Equals(il[i].operand))continue;
                int j=i-1;
                while(j>0&&il[j].code=="nop")j--;
                ShaderLookup(il[j]);
            }
        }
    }

    internal sealed partial class SceneCompiler
    {
        // A literal lookup retains the shader even if no material directly
        // references it. Preserve identity and query data independently from
        // whether the renderer has an implementation for its passes.
        Shader[] LookupShaders()
        {
            var lookups=scripts.ShaderNames.Select(Shader.Find).Where(s=>s).Distinct().ToArray();
            foreach(var shader in lookups){
                if(!scripts.UsesFeatures||drawPrograms.ContainsKey(shader)||data["compositors"]?[shader.name]!=null||
                    data["blitKernels"]?[shader.name]!=null)continue;
                string source=AssetDatabase.GetAssetPath(shader);
                if(!source.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))continue;
                var path=FileUtil.GetPhysicalPath(source);
                if(!File.Exists(path)||new FileInfo(path).Length>1024*1024)continue;
                string body=File.ReadAllText(path);
                try{
                    if(RegisterAttachments(shader,body)||SampleInput(body)==null)continue;
                    CaptureKernel(shader,body,source);
                }
                catch(Exception ex){
                    report.Warn("PS194",source,"Cannot measure "+shader.name+" as a full-screen filter. "+ex.Message);
                }
            }
            return lookups;
        }

        // Accept single-texture mesh blits too. Compare the shader's
        // actual response on the export GPU, including the alpha channel,
        // independent tint values and offsets between texels.
        static string SampleInput(string text)
        {
            var body=Regex.Replace(text,@"/\*.*?\*/|//[^\r\n]*"," ",RegexOptions.Singleline);
            if(Regex.IsMatch(body,@"\b_BlitTexture\b"))return "_BlitTexture";
            // A regular material may have a main texture too. Look for
            // a blit vertex program or an explicit full-screen pass.
            if(Regex.IsMatch(body,@"\b_MainTex\b")&&
                (Regex.IsMatch(body,@"\b_MainTex_TexelSize\b")||
                 Regex.IsMatch(body,@"#\s*pragma\s+vertex\s+vert_img\b")||
                 Regex.IsMatch(body,@"\bZTest\s+Always\b",RegexOptions.IgnoreCase)&&
                 Regex.IsMatch(body,@"\bZWrite\s+Off\b",RegexOptions.IgnoreCase)&&
                 Regex.IsMatch(body,@"\bCull\s+Off\b",RegexOptions.IgnoreCase)))
                return "_MainTex";
            return null;
        }
        void BindFilter(Material material,JObject surface,string path,string source)
        {
            CaptureKernel(material.shader,source,path);
            var entry=data["blitKernels"][material.shader.name];
            var values=new JObject();
            var scale=(string)entry["property"];
            if(scale!=null&&material.HasProperty(scale))values[scale]=material.GetFloat(scale);
            if((string)entry["tint"] is string tint){
                var v=material.GetVector(tint);
                values[tint]=new JArray(v.x,v.y,v.z,v.w);
            }
            if(values.Count!=0){
                data["filterMaterials"]??=new JObject();
                data["filterMaterials"][surface["materialId"].ToString()]=values;
            }
            assets.panelMaterials.Add(material);
        }

        static void SetTint(Material m,string name,bool color,Color tint)
        {
            if(name==null)return;
            if(color)m.SetColor(name,tint);
            else m.SetVector(name,tint);
        }

        // A shared, possibly fractional distance drives offsets in texels.
        // Recover taps from Unity's actual output and check a second impulse,
        // clamp edges, independent RGBA, sizes and multiple distances before
        // accepting the model. No source code or shader binary ships.
        void CaptureKernel(Shader shader,string body,string path)
        {
            if(data["blitKernels"]?[shader.name]!=null)return;
            if(shader.passCount<1||shader.passCount>8||!shader.isSupported)
                throw new NotSupportedException("Use a supported shader with one to eight full-screen passes.");
            if(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBFloat)||
                !SystemInfo.SupportsTextureFormat(TextureFormat.RGBAFloat))
                throw new NotSupportedException("Run export on a graphics device with floating-point texture support.");
            body=Regex.Replace(body,@"/\*.*?\*/|//[^\r\n]*"," ",RegexOptions.Singleline);
            foreach(var word in new[]{"_Time","_SinTime","_CosTime","_ScreenParams","_CameraDepthTexture","_CameraOpaqueTexture",
                "_CameraNormalsTexture","discard","clip(","_WorldSpaceCameraPos","_ScreenSize","unity_DeltaTime","_ProjectionParams","_ZBufferParams",
                "multi_compile ","shader_feature","_BlitScaleBiasRt","_BlitMipLevel","_BlitTextureSize"})
                if(body.Contains(word))throw new NotSupportedException("The shader uses "+word+".");
            string input=SampleInput(body)??throw new NotSupportedException("Expected a full-screen source texture.");
            string tint=null;
            bool color=false;
            var names=new SortedSet<string>(StringComparer.Ordinal);
            foreach(Match match in Regex.Matches(body,@"\b(?:float|half|real|fixed)\s+(_\w+)\s*;"))
                names.Add(match.Groups[1].Value);
            for(int i=0;i<shader.GetPropertyCount();i++){
                var name=shader.GetPropertyName(i);
                var kind=shader.GetPropertyType(i);
                if(name==input&&kind==ShaderPropertyType.Texture)continue;
                if(tint==null&&kind is ShaderPropertyType.Color or ShaderPropertyType.Vector){
                    tint=name;
                    color=kind==ShaderPropertyType.Color;
                    continue;
                }
                if(kind!=ShaderPropertyType.Float&&kind!=ShaderPropertyType.Range)
                    throw new NotSupportedException("Use one camera texture, one scalar distance and at most one color or vector multiplier.");
                names.Add(name);
            }
            if(names.Count>1)throw new NotSupportedException("Use a single distance parameter.");
            string key=names.FirstOrDefault();
            var material=new Material(shader){hideFlags=HideFlags.HideAndDontSave};
            try{
                var passes=new JArray();
                var modes=new JArray();
                float initial=key!=null&&material.HasProperty(key)?material.GetFloat(key):0f;
                Vector4 initialTint=tint!=null?material.GetVector(tint):Vector4.one;
                bool linear=QualitySettings.activeColorSpace==ColorSpace.Linear;
                int width=0;
                for(int pass=0;pass<material.passCount;pass++){
                    if(key!=null)material.SetFloat(key,1);
                    SetTint(material,tint,color,Color.white);
                    var taps=Impulse(material,pass,input);
                    if(key!=null&&taps.All(t=>t.x==0&&t.y==0))
                        throw new NotSupportedException("No spatial response detected at unit distance.");
                    var alpha=new HashSet<string>{"sample","opaque","clear"};
                    if(tint!=null){alpha.Add("scaled");alpha.Add("tint");}
                    foreach(float scale in key==null?new[]{1f}:new[]{0f,.375f,1f,1.5f,2f,3f,5.5f,initial}.Distinct()){
                        if(key!=null)material.SetFloat(key,scale);
                        foreach(var test in new[]{new Color(.78f,.41f,.94f,.26f),new Color(.13f,.71f,.55f,.83f)}){
                            Color gain=tint==null?Color.white:test;
                            SetTint(material,tint,color,gain);
                            if(color&&linear)gain=gain.linear;
                            bool wide=test.r>.5f;
                            VerifyKernel(material,pass,taps,scale,wide?31:18,wide?19:24,wide?47:71,input,gain,alpha);
                        }
                    }
                    if(alpha.Count!=1)throw new NotSupportedException("The filter alpha output is ambiguous.");
                    modes.Add(alpha.Single());
                    // Fractional offsets are a sum of up to four integer taps.
                    int count=key==null?taps.Count:taps.Sum(t=>(t.x==0?1:2)*(t.y==0?1:2));
                    if(count>48)throw new NotSupportedException("The filter requires too many fractional samples.");
                    width=Math.Max(width,count);
                    var row=new JArray();
                    foreach(var tap in taps)row.Add(new JArray(tap.x,tap.y,tap.z));
                    passes.Add(row);
                }
                data["filterTint"]=true;
                data["blitKernels"]??=new JObject();
                data["blitKernels"][shader.name]=new JObject{{"property",key},{"initial",initial},{"passes",passes},
                    {"input",input},{"tint",tint},{"color",color},{"alpha",modes},
                    {"multiplier",new JArray(initialTint.x,initialTint.y,initialTint.z,initialTint.w)}};
                data["kernelWidth"]=Math.Max((int?)data["kernelWidth"]??0,width);
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                report.Warn("PS193",path,"Measured "+shader.name+" in Unity as "+passes.Count+" texture filter pass(es), up to "+
                    width+" texture samples per pass."+(key!=null?" Set "+key+" for sample distance in texels.":"")+" Check edges and alpha in Preview.");
            }finally{UnityEngine.Object.DestroyImmediate(material);}
        }

        static List<Vector3> Impulse(Material m,int pass,string input)
        {
            const int w=57,h=47,px=21,py=15;
            var source=new Color[w*h];
            source[px+py*w]=Color.white;
            var target=RunBlitPass(m,source,w,h,pass,input);
            var taps=new List<Vector3>();
            float sum=0;
            for(int i=0;i<target.Length;i++){
                var c=target[i];
                if(!float.IsFinite(c.r)||Mathf.Abs(c.r-c.g)>.00005f||Mathf.Abs(c.r-c.b)>.00005f||!float.IsFinite(c.g)||!float.IsFinite(c.b))
                    throw new NotSupportedException("The filter must weight the RGB channels equally.");
                if(Mathf.Abs(c.r)<.00001f)continue;
                int x=px-i%w,y=py-i/w;
                if(c.r<0||taps.Count>=25||Math.Abs(x)>12||Math.Abs(y)>12)
                    throw new NotSupportedException("Use at most 25 positive taps within 12 texels at unit distance.");
                sum+=c.r;taps.Add(new Vector3(x,y,c.r));
            }
            if(Math.Abs(sum-1)>.001f||taps.Count==0)
                throw new NotSupportedException("The tap weights must preserve a constant color.");
            return taps;
        }

        static void VerifyKernel(Material m,int pass,List<Vector3> taps,float scale,int w,int h,int seed,
            string input,Color gain,HashSet<string> alpha)
        {
            var image=new Color[w*h];
            var rng=new System.Random(seed);
            float Next()=>(float)rng.NextDouble();
            for(int i=0;i<image.Length;i++)image[i]=new Color(Next(),Next(),Next(),Next());
            image[seed%image.Length]=Color.white;
            var result=RunBlitPass(m,image,w,h,pass,input);
            Color Pixel(int x,int y)=>image[Mathf.Clamp(x,0,w-1)+Mathf.Clamp(y,0,h-1)*w];
            for(int i=0;i<image.Length;i++){
                Color expected=Color.clear;
                foreach(var tap in taps){
                    float x=i%w+tap.x*scale,y=i/w+tap.y*scale;
                    int a=Mathf.FloorToInt(x),b=Mathf.FloorToInt(y);
                    var lo=Color.Lerp(Pixel(a,b),Pixel(a+1,b),x-a);
                    var hi=Color.Lerp(Pixel(a,b+1),Pixel(a+1,b+1),x-a);
                    expected+=Color.Lerp(lo,hi,y-b)*tap.z;
                }
                Color pixel=result[i];
                for(int channel=0;channel<3;channel++)
                    if(!(Mathf.Abs(expected[channel]*gain[channel]-pixel[channel])<=.002f))
                        throw new NotSupportedException("Pass "+pass+" does not match a linear clamp filter at distance "+scale+
                            " ("+i+", channel "+channel+", expected "+(expected[channel]*gain[channel])+", measured "+pixel[channel]+").");
                bool Matches(float a)=>Mathf.Abs(a-pixel.a)<=.002f;
                if(!Matches(expected.a))alpha.Remove("sample");
                if(!Matches(expected.a*gain.a))alpha.Remove("scaled");
                if(!Matches(gain.a))alpha.Remove("tint");
                if(!Matches(1))alpha.Remove("opaque");
                if(!Matches(0))alpha.Remove("clear");
                if(alpha.Count==0)throw new NotSupportedException("The filter has an unsupported alpha response.");
            }
        }
    }
    public static partial class LensBuild
    {
        // Express a weighted sum in the project's color space. Fractional
        // linear-project samples interpolate after decoding, not in sRGB.
        static void KernelSurface(string assets,string presets,int width)
        {
            var inputs=new List<string>{"extent","pixelStep","tint","alphaMode"};
            for(int i=0;i<width;i++)inputs.Add("offset"+i);
            PanelSurface(assets,presets,"filterPass",9480,(texture,emit)=>{
                emit("vec2 uv=system.getSurfaceUVCoord0();");
                emit("vec4 sum=vec4(0.0);");
                void Tap(string key,string uv,string weight){
                    emit($"vec4 {key}=baseTexture.sample(clamp({uv},extentInput.xy,extentInput.zw));");
                    emit($"if(colorInput1.x>0.5) {key}.rgb=mix({key}.rgb/12.92,pow(({key}.rgb+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),{key}.rgb));");
                    emit($"sum+={key}*{weight};");
                }
                for(int i=0;i<width;i++){
                    string offset="offset"+i+"Input";
                    emit($"if({offset}.z>0.0){{");
                    emit($"vec2 fromUV{i}=uv+{offset}.xy*pixelStepInput.xy;");
                    Tap("part"+i,"fromUV"+i,offset+".z");
                    emit("}");
                }
                emit("sum.rgb*=tintInput.rgb;");
                emit("sum.a=sum.a*alphaModeInput.x+alphaModeInput.y;");
                emit("sum=clamp(sum,vec4(0.0),vec4(1.0));");
                emit("if(colorInput1.x>0.5) sum.rgb=mix(12.92*sum.rgb,1.055*pow(sum.rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),sum.rgb));");
                emit("result=sum;");
            },parameters:inputs.ToArray());
        }
    }
}
