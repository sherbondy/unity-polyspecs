using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesCustomTextures {get;private set;}
        internal void CustomTargets()
        {
            UsesCustomTextures=UsesTargets=UsesValues=UsesPixels=UsesTextureReadback=UsesCompute=true;
        }
    }

    internal sealed partial class AssetCompiler
    {
        internal Action<CustomRenderTexture,string> collectCustom;
    }

    internal sealed partial class SceneCompiler
    {
        readonly Queue<(CustomRenderTexture target,string key)> pendingTextures = new Queue<(CustomRenderTexture,string)>();
        readonly Dictionary<Shader,string> textureKernels=new Dictionary<Shader,string>();
        readonly HashSet<Material> textureMaterials=new HashSet<Material>();

        void CollectTexture(CustomRenderTexture target,string key)
        {
            scripts.CustomTargets();
            pendingTextures.Enqueue((target,key));
        }

        JObject TargetInput(Material material)
        {
            var shader=material.shader;
            var values=new JObject();
            for(int i=0;i<shader.GetPropertyCount();i++){
                string key=shader.GetPropertyName(i);
                switch(shader.GetPropertyType(i)){
                    case ShaderPropertyType.Color:values[key]=new JArray("c",V(material.GetColor(key)));break;
                    case ShaderPropertyType.Vector:{
                        var a=material.GetVector(key);
                        values[key]=new JArray("v",new JArray(a.x,a.y,a.z,a.w));break;
                    }
                    case ShaderPropertyType.Texture:{
                        var tex=material.GetTexture(key);
                        if(tex&&tex.dimension!=TextureDimension.Tex2D)
                            throw new NotSupportedException("Use a 2D sample texture for "+key+".");
                        var scale=material.GetTextureScale(key);
                        var offset=material.GetTextureOffset(key);
                        values[key]=new JArray("t",tex?assets.TextureId(tex):null,shader.GetPropertyTextureDefaultName(i),
                            new JArray(scale.x,scale.y,offset.x,offset.y));
                        break;
                    }
                    case ShaderPropertyType.Int:values[key]=new JArray("i",material.GetInteger(key));break;
                    default:values[key]=new JArray("f",material.GetFloat(key));break;
                }
            }
            return values;
        }

        // Material references may discover another custom target. Drain the
        // queue to a fixed point before writing the texture table. TextureId
        // reserves each ID first, including cycles and double-buffer reads.
        void FinishCustomTargets()
        {
            if(!scripts.UsesCustomTextures)return;
            data["targets"]??=TargetProfile();
            data["pixels"]=true;
            data["hasDisplay"]=true;
            var records=new JObject();
            var programs=new JObject();
            data["customTextures"]=new JObject{{"assets",records},{"materials",programs}};
            var visited=new HashSet<Material>();
            void VisitProgram(Material mat,JObject surface)
            {
                if(!mat||!mat.shader||!visited.Add(mat))return;
                var shader=mat.shader;
                if(!textureMaterials.Contains(mat)){
                    string path=AssetDatabase.GetAssetPath(shader);
                    if(!path.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))return;
                    string physical=FileUtil.GetPhysicalPath(path);
                    if(!File.Exists(physical)||new FileInfo(physical).Length>8*1024*1024||
                        !File.ReadAllText(physical).Contains("UnityCustomRenderTexture.cginc"))return;
                }
                if(!textureKernels.TryGetValue(shader,out string program)){
                    program="surface"+textureKernels.Count;
                    textureKernels.Add(shader,program);
                }
                var id=surface["materialId"].ToString();
                programs[id]=new JObject{{"kernel",program},{"values",TargetInput(mat)},{"name",shader.name},
                    {"passes",mat.passCount},{"keywords",new JArray(mat.shaderKeywords)}};
                assets.panelMaterials.Add(mat);
            }
            JToken Input(Material material,string key)
            {
                if(!material)return JValue.CreateNull();
                textureMaterials.Add(material);
                var token=Reference(material,key);
                VisitProgram(material,(JObject)token["$material"]);
                return token;
            }
            var zones=new List<CustomRenderTextureUpdateZone>();
            void Save(CustomRenderTexture t,string key)
            {
                if(t.width>1024||t.height>1024||t.dimension!=TextureDimension.Tex2D||
                    t.volumeDepth!=1||t.antiAliasing!=1||t.enableRandomWrite)
                    throw new NotSupportedException("Use a 2D, single-sample Custom Render Texture up to 1024 per edge.");
                zones.Clear();
                t.GetUpdateZones(zones);
                var regions=new JArray();
                foreach(var zone in zones)regions.Add(new JObject{
                    {"center",V(zone.updateZoneCenter)},{"size",V(zone.updateZoneSize)},{"rotation",zone.rotation},
                    {"pass",zone.passIndex},{"swap",zone.needSwap}});
                var tex=t.initializationTexture;
                if(tex&&tex.dimension!=TextureDimension.Tex2D)
                    throw new NotSupportedException("Use a 2D initialization texture.");
                records[key]=new JObject{
                    {"material",Input(t.material,key)},{"initializationMaterial",Input(t.initializationMaterial,key)},
                    {"initializationTexture",tex?assets.TextureId(tex):null},{"initializationColor",V(t.initializationColor)},
                    {"initializationMode",(int)t.initializationMode},{"initializationSource",(int)t.initializationSource},
                    {"updateMode",(int)t.updateMode},{"updatePeriod",t.updatePeriod},{"doubleBuffered",t.doubleBuffered},
                    {"shaderPass",t.shaderPass},{"updateZoneSpace",(int)t.updateZoneSpace},{"wrapUpdateZones",t.wrapUpdateZones},
                    {"cubemapFaceMask",t.cubemapFaceMask},{"zones",regions}};
            }
            void Drain()
            {
                while(pendingTextures.Count>0){
                    var (target,key)=pendingTextures.Dequeue();
                    try{Save(target,key);}
                    catch(Exception e){report.Error("PS495",target.name,e.GetBaseException().Message);}
                }
            }
            Drain();
            foreach(var pair in standalonePasses.ToArray()){
                try{VisitProgram(pair.Key,pair.Value.surface);}
                catch(Exception e){report.Error("PS495",pair.Value.path,e.GetBaseException().Message);}
            }
            Drain();
        }

        void ExportTexturePrograms(JObject list)
        {
            foreach(var entry in textureKernels){
                var shader=entry.Key;
                try{
                    var program=KernelCompiler.TextureProgram(shader,shader.passCount);
                    list[entry.Value]=program;
                    report.assets["compute/"+shader.name+"/"+entry.Value]=Encoding.UTF8.GetByteCount(program.ToString(Newtonsoft.Json.Formatting.None));
                }catch(Exception e){
                    report.Error("PS495",shader.name,e.GetBaseException().Message);
                }
            }
        }
    }
}
