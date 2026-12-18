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
                if(!scripts.UsesFeatures||data["compositors"]?[shader.name]!=null||
                    data["blitKernels"]?[shader.name]!=null)continue;
                string source=AssetDatabase.GetAssetPath(shader);
                if(!source.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))continue;
                var path=FileUtil.GetPhysicalPath(source);
                if(!File.Exists(path)||new FileInfo(path).Length>1024*1024)continue;
                string body=File.ReadAllText(path);
                if(!body.Contains("_BlitTexture"))continue;
                try{CaptureKernel(shader,body,source);}
                catch(Exception ex){
                    report.Warn("PS194",source,"Cannot measure "+shader.name+" as a full-screen filter. "+ex.Message);
                }
            }
            return lookups;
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
            var names=new SortedSet<string>(StringComparer.Ordinal);
            foreach(Match match in Regex.Matches(body,@"\b(?:float|half|real|fixed)\s+(_\w+)\s*;"))
                names.Add(match.Groups[1].Value);
            for(int i=0;i<shader.GetPropertyCount();i++){
                var name=shader.GetPropertyName(i);
                var kind=shader.GetPropertyType(i);
                if(name=="_BlitTexture"&&kind==ShaderPropertyType.Texture)continue;
                if(kind!=ShaderPropertyType.Float&&kind!=ShaderPropertyType.Range)
                    throw new NotSupportedException("Use only the camera texture and one scalar distance.");
                names.Add(name);
            }
            if(names.Count>1)throw new NotSupportedException("Use a single distance parameter.");
            string key=names.FirstOrDefault();
            var material=new Material(shader){hideFlags=HideFlags.HideAndDontSave};
            try{
                var passes=new JArray();
                float initial=key!=null&&material.HasProperty(key)?material.GetFloat(key):0f;
                int width=0;
                for(int pass=0;pass<material.passCount;pass++){
                    if(key!=null)material.SetFloat(key,1);
                    var taps=Impulse(material,pass);
                    if(key!=null&&taps.All(t=>t.x==0&&t.y==0))
                        throw new NotSupportedException("No spatial response detected at unit distance.");
                    foreach(float scale in key==null?new[]{1f}:new[]{0f,.375f,1f,1.5f,2f,3f,initial}.Distinct()){
                        if(key!=null)material.SetFloat(key,scale);
                        VerifyKernel(material,pass,taps,scale,31,19,47);
                        VerifyKernel(material,pass,taps,scale,18,24,71);
                    }
                    // Fractional offsets are a sum of up to four integer taps.
                    int count=key==null?taps.Count:taps.Sum(t=>(t.x==0?1:2)*(t.y==0?1:2));
                    if(count>48)throw new NotSupportedException("The filter requires too many fractional samples.");
                    width=Math.Max(width,count);
                    var row=new JArray();
                    foreach(var tap in taps)row.Add(new JArray(tap.x,tap.y,tap.z));
                    passes.Add(row);
                }
                data["blitKernels"]??=new JObject();
                data["blitKernels"][shader.name]=new JObject{{"property",key},{"initial",initial},{"passes",passes}};
                data["kernelWidth"]=Math.Max((int?)data["kernelWidth"]??0,width);
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                report.Warn("PS193",path,"Measured "+shader.name+" in Unity as "+passes.Count+" texture filter pass(es), up to "+
                    width+" texture samples per pass."+(key!=null?" Set "+key+" for sample distance in texels.":"")+" Check edges and alpha in Preview.");
            }finally{UnityEngine.Object.DestroyImmediate(material);}
        }

        static List<Vector3> Impulse(Material m,int pass)
        {
            const int w=57,h=47,px=21,py=15;
            var source=new Color[w*h];
            source[px+py*w]=Color.white;
            var target=RunBlitPass(m,source,w,h,pass);
            var taps=new List<Vector3>();
            float sum=0;
            for(int i=0;i<target.Length;i++){
                var c=target[i];
                if(!float.IsFinite(c.r)||Mathf.Abs(c.r-c.g)>.00005f||Mathf.Abs(c.r-c.b)>.00005f||Mathf.Abs(c.r-c.a)>.00005f)
                    throw new NotSupportedException("The filter must weight RGBA equally.");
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

        static void VerifyKernel(Material m,int pass,List<Vector3> taps,float scale,int w,int h,int seed)
        {
            var image=new Color[w*h];
            var rng=new System.Random(seed);
            float Next()=>(float)rng.NextDouble();
            for(int i=0;i<image.Length;i++)image[i]=new Color(Next(),Next(),Next(),Next());
            image[seed%image.Length]=Color.white;
            var result=RunBlitPass(m,image,w,h,pass);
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
                for(int channel=0;channel<4;channel++)
                    if(!(Mathf.Abs(expected[channel]-result[i][channel])<=.002f))
                        throw new NotSupportedException("Pass "+pass+" does not match a linear clamp filter at distance "+scale+".");
            }
        }
    }
    public static partial class LensBuild
    {
        // Express a weighted sum in the project's color space. Fractional
        // linear-project samples interpolate after decoding, not in sRGB.
        static void KernelSurface(string assets,string presets,int width)
        {
            var inputs=new List<string>{"extent","pixelStep"};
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
                emit("sum=clamp(sum,vec4(0.0),vec4(1.0));");
                emit("if(colorInput1.x>0.5) sum.rgb=mix(12.92*sum.rgb,1.055*pow(sum.rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),sum.rgb));");
                emit("result=sum;");
            },parameters:inputs.ToArray());
        }
    }
}
