using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor;
using UnityEngine.Tilemaps;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<(Shader,bool),PanelShader> panelPrograms=new Dictionary<(Shader,bool),PanelShader>();
        internal readonly List<PanelShader> shaders=new List<PanelShader>();
        readonly Dictionary<Material,int> paints=new Dictionary<Material,int>();
        readonly JObject paintTable=new JObject();

        void CapturePanelShader(Renderer renderer,JObject node,string path)
        {
            if(!(renderer is SpriteRenderer||renderer is TilemapRenderer||renderer is ParticleSystemRenderer||renderer is LineRenderer||renderer is TrailRenderer))
                return;
            var mat=renderer.sharedMaterial;
            if(!mat||!mat.shader)return;
            var key=(mat.shader,!(renderer is SpriteRenderer));
            if(!panelPrograms.TryGetValue(key,out var shader)){
                string file=AssetDatabase.GetAssetPath(mat.shader);
                panelPrograms[key]=null;
                if(!file.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase))return;
                try{
                    shader=PanelShader.Compile("sg"+shaders.Count,file,key.Item2);
                    if(shader.UsesScene){
                        int? cutoff=CameraTextureLayer(camera);
                        if(!cutoff.HasValue)throw PanelShader.Gap("missing sorting-layer texture");
                        data["captureLayer"]=cutoff.Value;
                    }
                }catch(Exception error){
                    report.Warn("PS171",path,mat.shader.name+" uses the fallback material. "+error.Message);
                    return;
                }
                panelPrograms[key]=shader;
                shaders.Add(shader);
                var notes=shader.Vertex.Length>0?" Vertex transforms use object and scene coordinates.":"";
                if(shader.UsesScene)notes+=" The primary panel supplies the sorting-layer texture.";
                report.Warn("PS170",path,mat.shader.name+" translated to a Lens material. Compare noise, lighting, normals and precision in Preview."+notes);
            }
            if(shader==null)return;
            if(shader.UsesLighting)node["lit2D"]=true;
            else node.Remove("lit2D");
            assets.panelMaterials.Add(mat);
            if(!paints.TryGetValue(mat,out var id)){
                var source=assets.Surface(mat,path);
                id=(int)source["materialId"];
                paints[mat]=id;
                paintTable[id.ToString()]=source;
            }
            node["paint"]=id;
            node["shader"]=shader.id;
            if(shader.UsesScene)node["readsBackdrop"]=true;
        }

        JToken Parameter(Material mat,PanelShader.Input p)
        {
            string name=p.key;
            bool present=mat.HasProperty(name);
            if(p.Sampler){
                var tex=p.texture?p.texture:present?mat.GetTexture(name):null;
                if(!tex||tex==Texture2D.whiteTexture)return JValue.CreateNull();
                if(!(tex is Texture2D||tex is RenderTexture))return JValue.CreateNull();
                return p.kind=="normal"?assets.FlowTexture(tex):assets.TextureId(tex);
            }
            if(!present)return p.fallback??new JValue(0);
            if(p.kind=="color")return V(mat.GetColor(name));
            if(p.width==1)return mat.GetFloat(name);
            var v=mat.GetVector(name);
            return new JArray(v.x,v.y,v.z,v.w);
        }

        void FinishPanelShaders()
        {
            if(shaders.Count==0)return;
            var programs=new JObject();
            foreach(var program in shaders.ToArray()){
                try{
                    program.Finish(data["lightStyles"] as JArray);
                    programs[program.id]=program.Describe();
                }catch(NotSupportedException error){
                    // The complete set of 2D light textures is only known
                    // after capturing every scene. Never abort unrelated
                    // renders when this combination exceeds the sampler cap.
                    foreach(var node in data["nodes"].OfType<JObject>().Where(n=>(string)n["shader"]==program.id)){
                        node.Remove("shader");node.Remove("paint");node.Remove("readsBackdrop");
                    }
                    foreach(var key in panelPrograms.Where(p=>p.Value==program).Select(p=>p.Key).ToArray()){
                        report.Warn("PS171",key.Item1.name,"Using the fallback material. "+error.Message);
                        panelPrograms[key]=null;
                    }
                    shaders.Remove(program);
                }
            }
            if(shaders.Count==0)return;
            foreach(var pair in paints){
                var source=(JObject)paintTable[pair.Value.ToString()];
                var values=(JObject)(source["values"]??(source["values"]=new JObject()));
                var vectorKeys=new JArray();
                foreach(var entry in panelPrograms)if(entry.Key.Item1==pair.Key.shader&&entry.Value!=null){
                    foreach(var input in entry.Value.inputs){
                        switch(input.kind){
                            case "value":case "color":case "normal":case "mask":case "texture":case "constant":break;
                            default:continue;
                        }
                        var key="@"+input.key;
                        if(values[key]!=null)continue;
                        values[key]=Parameter(pair.Key,input);
                        if(input.kind=="value"&&input.width>1)vectorKeys.Add(key);
                    }
                }
                if(vectorKeys.Count>0)source["vectors"]=vectorKeys;
            }
            data["paints"]=paintTable;
            data["panelShaders"]=programs;
            if(shaders.Any(p=>p.UsesMasks||p.UsesNormals))assets.SpriteMasks(shaders.Any(p=>p.UsesNormals));
        }
    }
}
