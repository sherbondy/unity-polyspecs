using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        bool atlasLighting;

        void AmbientVolumes(JObject environment,UnityEngine.SceneManagement.Scene scene)
        {
#if UNITY_6000_7_OR_NEWER
            var probes=LightProbes.GetSharedLightProbesForScene(scene);
            if(!probes||probes.countSelf==0)return;
            var points=probes.GetPositionsSelf();
            var coefficients=probes.GetSHCoefficientsSelf();
#else
            var probes=LightmapSettings.lightProbes;
            if(!probes||probes.count==0)return;
            var points=probes.positions;
            var coefficients=probes.bakedProbes;
#endif
            if(coefficients.Length!=points.Length)
                throw new InvalidOperationException("Baked light probe sample count differs in "+scene.path);
            var samples=new JArray();
            for(int i=0;i<points.Length;i++)
                samples.Add(new JObject{{"p",Format.V(points[i])},{"sh",new JArray(Harmonics(coefficients[i]))}});
            var record=new JObject{{"name",probes.name},{"samples",samples}};
            // The Editor uses its own tie breaking for co-spherical cells.
            // Export those corners, preserving the source probe order for scripts.
            if(points.Length>=4){
                Lightmapping.Tetrahedralize(points,out var indices,out var positions);
                var byPoint=new Dictionary<Vector3,int>();
                for(int i=0;i<points.Length;i++)if(!byPoint.ContainsKey(points[i]))byPoint.Add(points[i],i);
                if(indices.Length%4==0&&indices.All(i=>i>=0&&i<positions.Length&&byPoint.ContainsKey(positions[i])))
                    record["cells"]=new JArray(indices.Select(i=>byPoint[positions[i]]));
                else report.Warn("PS492",scene.path,"Rebuilding light probe cells in the Lens. Compare the result near coplanar and equally spaced probes.");
            }
            // Do not sample a different additive scene's probe field. Only a
            // matching global collection can provide the mixed-light masks.
            var all=LightmapSettings.lightProbes;
            if(all&&all.count==points.Length&&all.positions.SequenceEqual(points)){
                var masks=new Vector4[points.Length];
                LightProbes.CalculateInterpolatedLightAndOcclusionProbes(points,null,masks);
                for(int i=0;i<masks.Length;i++){
                    var m=masks[i];
                    if(m!=Vector4.one)samples[i]["mask"]=new JArray(m.x,m.y,m.z,m.w);
                }
            }
            environment["lightProbes"]=record;
            data["volumeLighting"]=true;
        }


        void LightmapResources(JObject target,string path)
        {
            // Called inside the same lighting override as the scene's
            // environment. Indices in a preview belong to that scene.
            var list=LightmapSettings.lightmaps;
            if(list==null||list.Length==0)return;
            var entries=new JArray();
            bool directional=LightmapSettings.lightmapsMode==LightmapsMode.CombinedDirectional;
            bool occlusion=false;
            foreach(var record in list){
                var c=record?.lightmapColor;
                if(!c){entries.Add(JValue.CreateNull());continue;}
                var item=assets.Lightmap(c);
                if(record.lightmapDir)item["direction"]=assets.FlowTexture(record.lightmapDir);
                if(record.shadowMask){
                    item["mask"]=assets.FlowTexture(record.shadowMask);
                    occlusion=true;
                }
                entries.Add(item);
                atlasLighting=true;
            }
            target["lightmaps"]=entries;
            target["directional"]=directional;
            if(occlusion)report.Warn("PS491",path,"Shadow masks are available to scripts. Mixed lights do not combine baked occlusion with live shadows.");
        }
    }

    internal sealed partial class AssetCompiler
    {
        // The imported lightmap and active build target determine the decode,
        // independently of the user's Lens texture size limit.
        static string MapQuality()
        {
            var method=typeof(PlayerSettings).GetMethod("GetLightmapEncodingQualityForPlatform",
                BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static,null,new[]{typeof(BuildTarget)},null);
            return method?.Invoke(null,new object[]{EditorUserBuildSettings.activeBuildTarget})?.ToString();
        }

        internal static Vector2 DecodeMap(string quality,bool linear)
        {
            switch(quality){
                case "Low":return new Vector2(linear?4.59f:2f,0);
                case "Normal":return linear?new Vector2(34.493242f,2.2f):new Vector2(5,1);
                case "High":return new Vector2(1,0);
                default:throw new NotSupportedException("Unknown lightmap encoding "+quality);
            }
        }
        readonly Dictionary<Texture2D,JObject> capturedLightmaps=new Dictionary<Texture2D,JObject>();

        internal JObject Lightmap(Texture2D image)
        {
            if(capturedLightmaps.TryGetValue(image,out var previous))return (JObject)previous.DeepClone();
            string quality=MapQuality();
            if(image.format is TextureFormat.RGBAHalf or TextureFormat.RGBAFloat or TextureFormat.RGB9e5Float or TextureFormat.BC6H)quality="High";
            var factors=DecodeMap(quality,QualitySettings.activeColorSpace==ColorSpace.Linear);
            string id=quality=="High"?PackLightmap(image,out factors):FlowTexture(image);
            var value=new JObject{{"color",id},{"factor",factors.x},{"power",factors.y}};
            capturedLightmaps[image]=value;
            return value;
        }

        // Full HDR cannot go through an ordinary 8-bit Blit. Store the RGB
        // mantissas and a positive alpha multiplier with a per-image range.
        internal static Color32 EncodeIrradiance(Color rgb,float range)
        {
            float peak=Mathf.Max(0,Mathf.Max(rgb.r,Mathf.Max(rgb.g,rgb.b)));
            float a=Mathf.Clamp(Mathf.Ceil(peak*255/range),1,255)/255;
            float inv=1/(range*a);
            return new Color(rgb.r*inv,rgb.g*inv,rgb.b*inv,a);
        }
        string PackLightmap(Texture2D image,out Vector2 decode)
        {
            float factor=Mathf.Min(1,(float)limit/Mathf.Max(image.width,image.height));
            int w=Math.Max(1,Mathf.RoundToInt(image.width*factor)),h=Math.Max(1,Mathf.RoundToInt(image.height*factor));
            var old=RenderTexture.active;
            var target=RenderTexture.GetTemporary(w,h,0,RenderTextureFormat.ARGBFloat,RenderTextureReadWrite.Linear);
            Texture2D source=null,encoded=null;
            try{
                Graphics.Blit(image,target);RenderTexture.active=target;
                source=new Texture2D(w,h,TextureFormat.RGBAFloat,false,true);
                source.ReadPixels(new Rect(0,0,w,h),0,0,false);
                var rgb=source.GetRawTextureData<Color>();
                float range=1;
                for(int i=0;i<rgb.Length;i++){
                    var c=rgb[i];
                    Check(c.r);Check(c.g);Check(c.b);
                    range=Mathf.Max(range,Mathf.Max(c.r,Mathf.Max(c.g,c.b)));
                }
                encoded=new Texture2D(w,h,TextureFormat.RGBA32,false,true);
                var bytes=encoded.GetRawTextureData<Color32>();
                for(int i=0;i<bytes.Length;i++)bytes[i]=EncodeIrradiance(rgb[i],range);
                var png=encoded.EncodeToPNG();
                string key=Hash(png).Substring(0,24);
                if(textures[key]==null){
                    textures[key]=Convert.ToBase64String(png);
                    report.assets["lightmap/"+image.name+"/"+key.Substring(0,8)]=png.Length;
                    report.textures++;
                }
                string id=key+"-lm"+textureInfo.Count;
                textureInfo[id]=new JObject{{"name",image.name},{"image",key},{"width",w},{"height",h},
                    {"sourceWidth",image.width},{"sourceHeight",image.height},{"wrap",(int)TextureWrapMode.Clamp},
                    {"filter",(int)FilterMode.Bilinear},{"format",(int)image.format},{"mipmapCount",image.mipmapCount},
                    {"graphicsFormat",(int)image.graphicsFormat},{"sRGB",false}};
                decode=new Vector2(range,1);
                return id;
            }finally{
                RenderTexture.active=old;
                RenderTexture.ReleaseTemporary(target);
                if(source)UnityEngine.Object.DestroyImmediate(source);
                if(encoded)UnityEngine.Object.DestroyImmediate(encoded);
            }
        }
    }
}
