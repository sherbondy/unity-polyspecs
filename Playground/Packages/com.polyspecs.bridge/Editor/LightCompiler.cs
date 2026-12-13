using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        const string PlanarLight="UnityEngine.Rendering.Universal.Light2D";
        readonly HashSet<string> planarWarnings=new HashSet<string>();
        readonly SortedSet<int> lightStyles=new SortedSet<int>();
        void FinishLighting()
        {
            if(lightStyles.Count==0||data["hasDisplay"]==null)return;
            var asset=RendererData(camera);
            using var settings=asset?new SerializedObject(asset):null;
            var list=settings?.FindProperty("m_LightBlendStyles");
            if(program.Contains("\"set_blendStyleIndex\"")&&list!=null)
                for(int i=0;i<Math.Min(4,list.arraySize);i++)lightStyles.Add(i);
            var styles=new JArray();
            foreach(int i in lightStyles)
            {
                if(i<0||i>3)continue;
                var style=list!=null&&i<list.arraySize?list.GetArrayElementAtIndex(i):null;
                int mode=style?.FindPropertyRelative("blendMode")?.intValue??(1-i%2);
                int mask=style?.FindPropertyRelative("maskTextureChannel")?.intValue??(i<2?0:1);
                styles.Add(new JArray(i,Mathf.Clamp(mode,0,2),Mathf.Clamp(mask,0,8)));
            }
            if(styles.Count==0)styles.Add(new JArray(0,1,0));
            data["lightStyles"]=styles;
            if(styles.Any(s=>(int)s[2]!=0))assets.SpriteMasks();
        }
        static bool IsPlanarSurface(Renderer renderer)
        {
            if(!(renderer is SpriteRenderer||renderer is UnityEngine.Tilemaps.TilemapRenderer))return false;
            var m=renderer.sharedMaterial;
            if(!m||!m.shader)return false;
            var name=m.shader.name;
            return (name.Contains("Sprite-Lit")||name.Contains("Sprite-Light")||name.StartsWith("Shader Graphs/",StringComparison.Ordinal))&&
                name.IndexOf("unlit",StringComparison.OrdinalIgnoreCase)<0;
        }
        bool CapturePlanarLight(Behaviour light,JObject node,string path)
        {
            if(light.GetType().FullName!=PlanarLight)return false;
            if(!Standalone)return true;
            var type=Convert.ToInt32(PropertyOrField(light,"lightType"));
            var record=new JObject{{"enabled",light.enabled},{"lightType",type},
                {"blendStyleIndex",ReadMember(light,"blendStyleIndex",0)},
                {"lightOrder",ReadMember(light,"lightOrder",0)},
                {"color",V(ReadMember(light,"color",Color.white))},
                {"intensity",ReadMember(light,"intensity",1f)},
                {"overlapOperation",Convert.ToInt32(PropertyOrField(light,"overlapOperation"))},
                {"alpha",PropertyOrField(light,"overlapOperation")?.ToString()=="AlphaBlend"}};
            lightStyles.Add((int)record["blendStyleIndex"]);
            using(var source=new SerializedObject(light)){
                var prop=source.FindProperty("m_ApplyToSortingLayers");
                if(prop!=null)record["layers"]=new JArray(Enumerable.Range(0,prop.arraySize)
                    .Select(i=>SortingLayer.GetLayerValueFromID(prop.GetArrayElementAtIndex(i).intValue)).Distinct().OrderBy(x=>x));
            }
            if(type==2||type==3){
                var cookie=PropertyOrField(light,"lightCookieSprite") as Sprite;
                if(cookie)record["cookie"]=assets.SpriteId(cookie);
            }
            if(type==0||type==1){
                var points=ReadMember(light,"shapePath",Array.Empty<Vector3>());
                if(points!=null)record["path"]=new JArray(points.Select(p=>V(p)));
                record["shapeLightFalloffSize"]=ReadMember(light,"shapeLightFalloffSize",.5f);
            }
            if(type==3)foreach(var k in new[]{"pointLightInnerRadius","pointLightOuterRadius","pointLightInnerAngle","pointLightOuterAngle"})
                record[k]=ReadMember(light,k,0f);
            if(type==1||type==3)record["falloffIntensity"]=ReadMember(light,"falloffIntensity",.5f);
            node["light2D"]=record;
            data["light2D"]=true;
            if(QualitySettings.activeColorSpace==ColorSpace.Linear)data["linear2D"]=true;
            if(planarWarnings.Add(light.gameObject.scene.path))
                report.Warn("PS160",path,"2D lights use offscreen color buffers on orthographic panels. The primary renderer supplies up to four blend styles. Cookie falloff, normals, shadows, custom shaders and volumetric lighting can differ from URP.");
            return true;
        }
    }
}
