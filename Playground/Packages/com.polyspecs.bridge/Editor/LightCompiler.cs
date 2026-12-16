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
        readonly HashSet<Behaviour> previewGlobals=new HashSet<Behaviour>();

        // URP registers global lights across preview scenes. A light from
        // level A must not collide with level B merely because we compile
        // both levels in one pass. Detach only globals in our own disposable
        // copies after the whole level has loaded. Duplicate globals within
        // a level still go through URP's own validation on load.
        void IsolatePreviewGlobals(GameObject[] roots)
        {
            foreach(var root in roots)
            foreach(var light in root.GetComponentsInChildren<Behaviour>())
            {
                if(!light||!light.isActiveAndEnabled||light.GetType().FullName!=PlanarLight||
                   PropertyOrField(light,"lightType")?.ToString()!="Global")continue;
                if(!previewScenes.Contains(light.gameObject.scene))
                    throw new InvalidOperationException("Expected a private scene copy.");
                previewGlobals.Add(light);
                light.enabled=false;
            }
        }

        readonly HashSet<string> planarWarnings=new HashSet<string>();
        readonly SortedSet<int> lightStyles=new SortedSet<int>();
        readonly HashSet<int> normalStyles=new HashSet<int>();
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
                var row=new JArray(i,Mathf.Clamp(mode,0,2),Mathf.Clamp(mask,0,8));
                if(normalStyles.Contains(i)||normalStyles.Count>0&&program.Contains("\"set_blendStyleIndex\""))row.Add(true);
                styles.Add(row);
            }
            if(styles.Count==0)styles.Add(new JArray(0,1,0));
            data["lightStyles"]=styles;
            if(normalStyles.Count>0)data["normal2D"]=true;
            if(normalStyles.Count>0||styles.Any(s=>(int)s[2]!=0))assets.SpriteMasks(normalStyles.Count>0);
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
        static void LightLayers(Behaviour component,JObject record)
        {
            using var source=new SerializedObject(component);
            var prop=source.FindProperty("m_ApplyToSortingLayers");
            if(prop!=null)record["layers"]=new JArray(Enumerable.Range(0,prop.arraySize)
                .Select(i=>SortingLayer.GetLayerValueFromID(prop.GetArrayElementAtIndex(i).intValue)).Distinct().OrderBy(x=>x));
        }
        bool CapturePlanarCaster(Behaviour caster,JObject node,string path)
        {
            if(caster.GetType().FullName!="UnityEngine.Rendering.Universal.ShadowCaster2D")return false;
            if(!Standalone)return true;
            var points=ReadMember(caster,"shapePath",Array.Empty<Vector3>());
            using var source=new SerializedObject(caster);
            int? provider=source.FindProperty("m_ShadowCastingSource")?.intValue;
            if(provider==0)return true;
            bool sprite=false;
            int collider=-1;
            if(provider==2){
                var supplied=source.FindProperty("m_ShadowShape2DComponent")?.objectReferenceValue as Component;
                if(supplied&&supplied.gameObject==caster.gameObject){
                    sprite=supplied is SpriteRenderer;
                    if(supplied is BoxCollider2D||supplied is CircleCollider2D||supplied is CapsuleCollider2D||supplied is PolygonCollider2D){
                        var options=caster.GetComponents<Collider2D>().Where(SupportedShape).ToList();
                        collider=options.IndexOf((Collider2D)supplied);
                    }
                }
            }
            if(provider==2?!sprite&&collider<0:points==null||points.Length<3||points.Length>2048){
                report.Warn("PS172",path,"2D shadow needs a closed Shape Editor contour with 3–2048 points, a SpriteRenderer or a local box, circle, capsule or polygon Collider2D. This silhouette does not cast.");
                return true;
            }
            var option=PropertyOrField(caster,"castingOption");
            int flags=option!=null?Convert.ToInt32(option):
                ReadMember(caster,"castsShadows",true)?ReadMember(caster,"selfShadows",false)?2:1:ReadMember(caster,"selfShadows",false)?0:3;
            var record=new JObject{{"enabled",caster.enabled},{"castingOption",flags},
                {"face",collider>=0||caster.TryGetComponent<Renderer>(out var renderer)&&renderer.sharedMaterials.Length>0},
                {"path",new JArray((points??Array.Empty<Vector3>()).Select(p=>V(p)))}};
            if(sprite)record["sprite"]=true;
            if(collider>=0)record["collider"]=collider;
            LightLayers(caster,record);
            node["shadow2D"]=record;
            data["shadow2D"]=true;
            return true;
        }
        bool CapturePlanarLight(Behaviour light,JObject node,string path)
        {
            if(light.GetType().FullName!=PlanarLight)return false;
            if(!Standalone)return true;
            var type=Convert.ToInt32(PropertyOrField(light,"lightType"));
            var record=new JObject{{"enabled",light.enabled||previewGlobals.Contains(light)},{"lightType",type},
                {"blendStyleIndex",ReadMember(light,"blendStyleIndex",0)},
                {"lightOrder",ReadMember(light,"lightOrder",0)},
                {"color",V(ReadMember(light,"color",Color.white))},
                {"intensity",ReadMember(light,"intensity",1f)},
                {"overlapOperation",Convert.ToInt32(PropertyOrField(light,"overlapOperation"))},
                {"alpha",PropertyOrField(light,"overlapOperation")?.ToString()=="AlphaBlend"}};
            lightStyles.Add((int)record["blendStyleIndex"]);
            var quality=PropertyOrField(light,"normalMapQuality");
            if(quality!=null)record["normalMapQuality"]=Convert.ToInt32(quality);
            // Distance is readable even for a light whose normal map is
            // disabled, including global lights. Keep it separate from the
            // flag which determines the direction buffer membership.
            record["normalMapDistance"]=ReadMember(light,"normalMapDistance",3f);
            if(quality!=null&&quality.ToString()!="Disabled"){
                normalStyles.Add((int)record["blendStyleIndex"]);
            }
            LightLayers(light,record);
            record["shadowsEnabled"]=ReadMember(light,"shadowsEnabled",false);
            record["shadowIntensity"]=ReadMember(light,"shadowIntensity",1f);
            record["shadowSoftness"]=ReadMember(light,"shadowSoftness",0f);
            record["shadowSoftnessFalloffIntensity"]=ReadMember(light,"shadowSoftnessFalloffIntensity",.5f);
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
                report.Warn("PS160",path,"2D lights use offscreen color buffers on orthographic panels. The primary renderer supplies up to four blend styles. Lights with normal maps use the intensity-weighted direction per blend style. Shape Editor shadow contours use a radial depth profile. Check cookie falloff, overlapping highlights, shadow edges and volumetric lighting.");
            return true;
        }
    }
}
