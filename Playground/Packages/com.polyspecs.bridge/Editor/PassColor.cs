using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        int inFeature;
        readonly HashSet<Material> checkedBlits=new HashSet<Material>();

        // Export a bounded RGBA transform, never shader text. Only a single
        // whole-image, affine color blit qualifies. Exercise
        // the actual Unity pass on two grids before accepting a fit.
        void CheckBlit(Material mat,JObject surface,string path)
        {
            if(!mat||!mat.shader||!checkedBlits.Add(mat)||surface["copyPass"]!=null)return;
            string source=AssetDatabase.GetAssetPath(mat.shader);
            if(!source.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))return;
            source=FileUtil.GetPhysicalPath(source);
            if(!File.Exists(source))return;
            var file=new FileInfo(source);
            if(file.Length>1024*1024)return;
            string body=File.ReadAllText(source);
            if(!body.Contains("_BlitTexture"))return;
            try{
                if(mat.passCount!=1||!mat.shader.isSupported)
                    throw new NotSupportedException("The material must have one supported pass.");
                foreach(var word in new[]{"_Time","_SinTime","_CosTime","_ScreenParams","_CameraDepthTexture","_CameraOpaqueTexture","_CameraNormalsTexture","discard","clip(","_WorldSpaceCameraPos","_ScreenSize","unity_DeltaTime","_ProjectionParams","_ZBufferParams","_BlitTexture_TexelSize"})
                    if(body.Contains(word))throw new NotSupportedException("The shader uses "+word+".");
                if(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBFloat)||
                    !SystemInfo.SupportsTextureFormat(TextureFormat.RGBAFloat))
                    throw new NotSupportedException("Run export on a graphics device with floating-point texture support.");
                if(checkedBlits.Count>64)throw new NotSupportedException("Use up to 64 renderer feature materials.");
                var transform=ProbeBlit(mat);
                var range=PassRange(mat,transform);
                int id=(int)surface["materialId"];
                data["colorPasses"]??=new JObject();
                data["colorPasses"][id.ToString()]=new JArray(transform);
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                if(range!=null){
                    data["colorRanges"]??=new JObject();
                    data["colorRanges"][id.ToString()]=range;
                }
                assets.panelMaterials.Add(mat);
                string change=range!=null?" Animate "+range["name"]+" within its Range. Rebuild for other changes.":" Rebuild after editing the material.";
                report.Warn("PS193",path,"Captured "+mat.name+" as a color transform."+change+" Check transparency and gradients in Preview.");
            }catch(Exception ex){
                report.Error("PS194",path,"Cannot map the full-screen pass "+mat.name+". "+ex.Message);
            }
        }

        // A single Range can animate without another Lens shader. Test the
        // authored material, both ends and three interior values on distinct
        // input colors. Never change a property on the user's material.
        static JObject PassRange(Material original,float[] initial)
        {
            var shader=original.shader;
            var probe=new Material(original){hideFlags=HideFlags.HideAndDontSave};
            try{
                int attempts=0;
                for(int i=0;i<shader.GetPropertyCount()&&attempts<4;i++){
                    if(shader.GetPropertyType(i)!=ShaderPropertyType.Range)continue;
                    var name=shader.GetPropertyName(i);
                    if(name=="_Smoothness"||name=="_Metallic"||name=="_Glossiness"||name=="_GlossMapScale")continue;
                    var bounds=shader.GetPropertyRangeLimits(i);
                    float start=original.GetFloat(name);
                    if(!(bounds.x<bounds.y&&start>=bounds.x&&start<=bounds.y))continue;
                    attempts++;
                    float[] At(float t){
                        probe.SetFloat(name,Mathf.Lerp(bounds.x,bounds.y,t));
                        return ProbeBlit(probe);
                    }
                    try{
                        var a=At(0);var b=At(1);
                        bool different=false;
                        for(int j=0;j<a.Length;j++)different|=Mathf.Abs(a[j]-b[j])>.002f;
                        if(!different)continue;
                        bool Match(float[] actual,float t){
                            for(int j=0;j<a.Length;j++)
                                if(Mathf.Abs(actual[j]-Mathf.Lerp(a[j],b[j],t))>.002f)return false;
                            return true;
                        }
                        if(!Match(initial,Mathf.InverseLerp(bounds.x,bounds.y,start))||
                           !Match(At(.23f),.23f)||!Match(At(.5f),.5f)||!Match(At(.81f),.81f))continue;
                        return new JObject{{"name",name},{"initial",start},{"min",bounds.x},{"max",bounds.y},
                            {"low",new JArray(a)},{"high",new JArray(b)}};
                    }catch(NotSupportedException){ /* The authored value can still be baked. */ }
                    finally{probe.SetFloat(name,start);}
                }
                return null;
            }finally{UnityEngine.Object.DestroyImmediate(probe);}
        }

        static float[] ProbeBlit(Material material)
        {
            // Row-major affine rows. The fifth value in each row is its bias.
            var weights=new float[20];
            uint state=17591;
            float Channel(){
                state=unchecked(state*1664525u+1013904223u);
                return (state>>16)/65535f;
            }
            foreach(int width in new[]{16,32}){
                const int samples=256;
                int height=samples/width;
                var colors=new Color[samples];
                for(int i=0;i<samples;i++){
                    colors[i]=width==16&&i<16?new Color(i&1,(i>>1)&1,(i>>2)&1,(i>>3)&1):
                        new Color(Channel(),Channel(),Channel(),Channel());
                }
                var read=RunBlit(material,colors,width,height);
                if(width==16){
                    for(int row=0;row<4;row++){
                        weights[5*row+4]=read[0][row];
                        for(int i=0;i<4;i++)weights[5*row+i]=read[1<<i][row]-read[0][row];
                    }
                }
                for(int i=0;i<samples;i++)for(int row=0;row<4;row++){
                    float actual=read[i][row];
                    float target=weights[5*row+4];
                    for(int j=0;j<4;j++)target+=colors[i][j]*weights[5*row+j];
                    if(float.IsNaN(actual)||float.IsInfinity(actual)||actual<-.002f||actual>1.002f||
                       float.IsNaN(target)||Mathf.Abs(actual-target)>.002f)
                        throw new NotSupportedException("Use a single, fixed color transform. Spatial sampling, nonlinear curves and HDR outputs need a custom effect.");
                }
            }
            return weights;
        }

        static Color[] RunBlit(Material material,Color[] colors,int width,int height)
        {
            var previous=RenderTexture.active;
            RenderTexture target=null;
            Texture2D texture=null;
            using(var cmd=new CommandBuffer{name="PolySpecs color check"}){
                try{
                    target=RenderTexture.GetTemporary(width,height,0,RenderTextureFormat.ARGBFloat,RenderTextureReadWrite.Linear);
                    texture=new Texture2D(width,height,TextureFormat.RGBAFloat,false,true){filterMode=FilterMode.Point};
                    texture.SetPixels(colors);texture.Apply(false,false);
                    var block=new MaterialPropertyBlock();
                    block.SetTexture("_BlitTexture",texture);
                    block.SetVector("_BlitScaleBias",new Vector4(1,1,0,0));
                    block.SetFloat("_BlitMipLevel",0);
                    cmd.SetRenderTarget(target);
                    cmd.ClearRenderTarget(false,true,new Color(8,8,8,8));
                    cmd.DrawProcedural(Matrix4x4.identity,material,0,MeshTopology.Triangles,3,1,block);
                    Graphics.ExecuteCommandBuffer(cmd);
                    RenderTexture.active=target;
                    texture.ReadPixels(new Rect(0,0,width,height),0,0,false);
                    return texture.GetPixels();
                }finally{
                    RenderTexture.active=previous;
                    if(target)RenderTexture.ReleaseTemporary(target);
                    if(texture)UnityEngine.Object.DestroyImmediate(texture);
                }
            }
        }
    }

    public static partial class LensBuild
    {
        static void PassColorSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"resolveColor",9450,(texture,emit)=>{
                emit("vec4 pixel=baseTexture.sample(system.getSurfaceUVCoord0());");
                emit("if(colorInput1.x>0.5)pixel.rgb=mix(pixel.rgb/12.92,pow((pixel.rgb+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),pixel.rgb));");
                emit("vec4 grade=vec4(dot(matrixRInput,pixel),dot(matrixGInput,pixel),dot(matrixBInput,pixel),dot(matrixAInput,pixel))+gradeBiasInput;");
                emit("grade=clamp(grade,vec4(0.0),vec4(1.0));");
                emit("if(colorInput1.x>0.5)grade.rgb=mix(12.92*grade.rgb,1.055*pow(grade.rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),grade.rgb));");
                emit("result=grade;");
            },parameters:new[]{"matrixR","matrixG","matrixB","matrixA","gradeBias"});
        }
    }
}
