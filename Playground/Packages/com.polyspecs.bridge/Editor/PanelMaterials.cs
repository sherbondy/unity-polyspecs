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

        readonly Dictionary<Shader,bool> spriteTargets=new Dictionary<Shader,bool>();
        readonly List<(JObject node,Material mat,bool batch,string path)> panelSlots=new List<(JObject,Material,bool,string)>();
        readonly Dictionary<Shader,string> panelReferences=new Dictionary<Shader,string>();

        bool SpriteReference(Shader asset,string path)
        {
            if(!asset)return false;
            if(!spriteTargets.TryGetValue(asset,out bool sprite)){
                var file=AssetDatabase.GetAssetPath(asset);
                if(file.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase)){
                    // A malformed reference still needs the compiler diagnostic.
                    try{sprite=PanelShader.SpriteTarget(file);}
                    catch(Exception){sprite=false;}
                }
                spriteTargets[asset]=sprite;
            }
            if(sprite&&!panelReferences.ContainsKey(asset))panelReferences.Add(asset,path);
            return sprite;
        }

        void CaptureShaderReference(Shader asset,string path)
        {
            if(!SpriteReference(asset,path))SpatialProgram(asset,path);
        }

        void CaptureMaterialReference(Material mat,string path)
        {
            if(SpriteReference(mat.shader,path))PanelPaint(mat,path);
            else CaptureSpatialMaterial(mat,path);
        }

        int PanelPaint(Material mat,string path)
        {
            assets.panelMaterials.Add(mat);
            if(!paints.TryGetValue(mat,out int id)){
                var source=assets.Surface(mat,path);
                id=(int)source["materialId"];
                paints[mat]=id;
                paintTable[id.ToString()]=source;
            }
            var description=(JObject)paintTable[id.ToString()];
            description["shader"]=mat.shader.name;
            if(mat.shaderKeywords.Length!=0)description["keywords"]=new JArray(mat.shaderKeywords);
            return id;
        }

        // A graph used by a SpriteRenderer and a batched renderer has two
        // vertex layouts. Both use the same shared Material and parameters.
        void CapturePanelVariants(string program)
        {
            bool swap=program.Contains("set_shader")||program.Contains("set_sharedMaterial")||
                program.Contains("set_material")||program.Contains("SetMaterials")||program.Contains("SetSharedMaterials");
            if(swap)foreach(var pair in panelPrograms)
                if(pair.Value!=null&&!panelReferences.ContainsKey(pair.Key.Item1))
                    panelReferences.Add(pair.Key.Item1,pair.Key.Item1.name);
            // An unlit material referenced by a script may be used for
            // both a mesh and an Image. Retain both vertex layouts.
            if(swap&&data["ui"]!=null)
                foreach(var pair in spatialPrograms)
                    if(pair.Value!=null&&!pair.Value.forward&&!panelReferences.ContainsKey(pair.Key))
                        panelReferences.Add(pair.Key,pair.Key.name);
            if(panelReferences.Count==0)return;
            bool individual=panelSlots.Any(s=>!s.batch)||data["panelMaterials"]!=null||swap&&data["ui"]!=null,batch=panelSlots.Any(s=>s.batch);
            foreach(var pair in panelReferences){
                if(!swap&&data["panelMaterials"]==null&&panelPrograms.Any(p=>p.Key.Item1==pair.Key))continue;
                if(individual||!batch)PanelProgram(pair.Key,false,pair.Value);
                if(batch)PanelProgram(pair.Key,true,pair.Value);
            }
            // Only keep otherwise unreferenced default materials if a
            // running script can actually assign a graph to their renderer.
            if(swap)foreach(var slot in panelSlots){
                if(slot.node["paint"]!=null||!slot.mat||!slot.mat.shader)continue;
                if(!panelPrograms.Any(p=>p.Key.Item2==slot.batch&&p.Value!=null))continue;
                slot.node["paint"]=PanelPaint(slot.mat,slot.path);
            }
        }

        PanelShader PanelProgram(Shader asset,bool batch,string path)
        {
            var key=(asset,batch);
            if(!panelPrograms.TryGetValue(key,out var shader)){
                string file=AssetDatabase.GetAssetPath(asset);
                panelPrograms[key]=null;
                if(!file.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase))return null;
                try{
                    shader=PanelShader.Compile("sg"+shaders.Count,file,key.Item2);
                    if(shader.UsesScene){
                        int? cutoff=CameraTextureLayer(camera);
                        if(!cutoff.HasValue)throw PanelShader.Gap("missing sorting-layer texture");
                        data["captureLayer"]=cutoff.Value;
                    }
                }catch(Exception error){
                    report.Warn("PS171",path,asset.name+" uses the fallback material. "+error.Message);
                    return null;
                }
                panelPrograms[key]=shader;
                shaders.Add(shader);
                if(shader.axes||shader.mainLight||shader.sunRadiance)assets.forward=true;
                var notes=shader.Vertex.Length>0?" Vertex transforms use object and scene coordinates.":"";
                if(shader.UsesOpaque){
                    data["captureOpaque"]=true;
                    report.Warn("PS519",path,asset.name+" samples the opaque scene of the primary game screen. Enable Opaque Texture in URP or on that camera. Other views, the headset background and transparent surfaces are excluded.");
                }
                if(shader.UsesScene)notes+=" The primary panel supplies the sorting-layer texture.";
            if(shader.customInk)report.Warn("PS518",path,asset.name+" uses a custom text or SVG gradient branch. The panel shader applies to fills and images. Glyphs and gradient geometry use their own materials.");
                report.Warn("PS170",path,asset.name+" translated to a Lens material. Compare noise, lighting, normals and precision in Preview."+notes);
            }
            return shader;
        }

        // Graphic has its own tint, sprite and canvas batching lifecycle.
        // Keep its shader parameters on an independent material slot, just
        // as SpriteRenderer does. Never replace its generated UI geometry.
        void CaptureGraphicShader(UnityEngine.UI.Graphic graphic,JObject node,string path)
        {
            var mat=graphic.material;
            if(!mat||!mat.shader||mat==graphic.defaultMaterial)return;
            var shader=PanelProgram(mat.shader,false,path);
            if(shader==null)return;
            panelSlots.Add((node,mat,false,path));
            node["paint"]=PanelPaint(mat,path);
            node["shader"]=shader.id;
            if(shader.UsesScene)node["readsBackdrop"]=true;
            if(shader.UsesLighting)node["lit2D"]=true;
        }

        // A ribbon is one generated strip. Every additional material renders
        // another pass over that strip with its own texture transform and block.
        JArray RibbonSurfaces(Renderer renderer,JObject node,string path)
        {
            var slots=renderer.sharedMaterials;
            var parts=new JArray();
            if(slots.Length==0){parts.Add(assets.Surface(null,path,true));return parts;}
            for(int i=0;i<slots.Length;i++){
                var mat=slots[i];
                var part=assets.Surface(mat,path,true);
                if(i>0){part["pass"]=i;part["slot"]=i;}
                parts.Add(part);
                if(!mat||!mat.shader)continue;
                panelSlots.Add((part,mat,true,path));
                var shader=PanelProgram(mat.shader,true,path);
                if(shader==null)continue;
                part["paint"]=PanelPaint(mat,path);
                if(shader.UsesLighting)node["lit2D"]=true;
            }
            return parts;
        }
        void CapturePanelShader(Renderer renderer,JObject node,string path)
        {
            if(!(renderer is SpriteRenderer||renderer is TilemapRenderer||renderer is ParticleSystemRenderer))
                return;
            var mat=renderer.sharedMaterial;
            if(!mat||!mat.shader)return;
            bool batch=!(renderer is SpriteRenderer);
            panelSlots.Add((node,mat,batch,path));
            var shader=PanelProgram(mat.shader,batch,path);
            if(shader==null)return;
            if(shader.UsesLighting)node["lit2D"]=true;
            else node.Remove("lit2D");
            node["paint"]=PanelPaint(mat,path);
            node["shader"]=shader.id;
            if(shader.UsesScene)node["readsBackdrop"]=true;
        }

        JToken Parameter(Material mat,PanelShader.Input p)
        {
            string name=p.key;
            if(p.kind=="keyword")return mat.IsKeywordEnabled(name)?1:0;
            if(p.kind=="tiling"){
                string map=name.Substring(0,name.Length-3);
                if(!mat.HasProperty(map))return p.fallback;
                var scale=mat.GetTextureScale(map);var offset=mat.GetTextureOffset(map);
                return new JArray(scale.x,scale.y,offset.x,offset.y);
            }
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

        void CollectParameters(Material mat,JObject source,IEnumerable<PanelShader> programs)
        {
            var values=(JObject)(source["values"]??(source["values"]=new JObject()));
            var vectorKeys=new JArray();
            foreach(var program in programs){
                foreach(var input in program.inputs){
                    switch(input.kind){
                        case "value":case "color":case "normal":case "mask":case "texture":case "constant":case "tiling":case "keyword":break;
                        default:continue;
                    }
                    var key="@"+input.key;
                    if(values[key]!=null)continue;
                    values[key]=Parameter(mat,input);
                    if((input.kind=="value"||input.kind=="tiling")&&input.width>1)vectorKeys.Add(key);
                }
            }
            if(vectorKeys.Count>0)source["vectors"]=vectorKeys;
        }

        void FinishPanelShaders()
        {
            if(shaders.Count==0)return;
            var programs=new JObject();
            foreach(var program in shaders.ToArray()){
                try{
                    program.Finish(data["lightStyles"] as JArray,(int?)data["forward"]?["limit"]??0,
                        data["fog"]!=null,data["probes"]!=null||data["forward"]?["reflectionAtlas"]!=null,atlasLighting,(int?)data["forward"]?["cookies"]??0,data["forward"]?["fixedExposure"]!=null);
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
                    DropSpatial(program,error.Message);
                    shaders.Remove(program);
                }
            }
            if(shaders.Count==0)return;
            foreach(var pair in paints){
                var source=(JObject)paintTable[pair.Value.ToString()];
                CollectParameters(pair.Key,source,MaterialPrograms(pair.Key.shader));
            }
            foreach(var pair in spatialPrograms){
                if(pair.Value!=null)GraphDefaults(pair.Key,pair.Value,(JObject)programs[pair.Value.id]);
            }
            var sprites=new JObject();
            foreach(var pair in panelPrograms){
                var graph=pair.Value;
                if(graph==null)continue;
                var asset=pair.Key.Item1;
                var row=(JObject)(sprites[asset.name]??=new JObject());
                var view=new JObject{{"shader",graph.id}};
                if(graph.UsesScene)view["readsBackdrop"]=true;
                if(graph.UsesLighting)view["lit2D"]=true;
                row[graph.batch?"batch":"sprite"]=view;
                if(data["materialOps"]!=null)GraphDefaults(asset,graph,(JObject)programs[graph.id]);
            }
            if(sprites.Count>0)data["spriteShaders"]=sprites;
            data["paints"]=paintTable;
            data["panelShaders"]=programs;
            var lookup=new JObject();
            foreach(var pair in spatialPrograms)if(pair.Value!=null)lookup[pair.Key.name]=pair.Value.id;
            if(lookup.Count>0)data["spatialShaders"]=lookup;
            if(shaders.Any(p=>p.UsesMasks||p.UsesNormals))assets.SpriteMasks(shaders.Any(p=>p.UsesNormals));
        }
    }
}
