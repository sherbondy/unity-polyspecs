using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<Shader,PanelShader> spatialPrograms=new Dictionary<Shader,PanelShader>();

        void CaptureSpatialShader(Renderer renderer,string path)
        {
            if(!(renderer is MeshRenderer||renderer is SkinnedMeshRenderer))return;
            foreach(var mat in renderer.sharedMaterials)CaptureSpatialMaterial(mat,path);
        }

        PanelShader SpatialProgram(Shader asset,string path)
        {
            if(!asset||AssetCompiler.PointerOverlay(asset))return null;
            if(spatialPrograms.TryGetValue(asset,out var shader))return shader;
            spatialPrograms[asset]=null;
            string file=AssetDatabase.GetAssetPath(asset);
            bool raster=file.EndsWith(".shader",StringComparison.OrdinalIgnoreCase);
            if(!raster&&!file.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase))return null;
            try{
                // A fullscreen graph is evaluated by its renderer feature.
                // A field on a behaviour can retain that same material.
                string source=UnityEditor.FileUtil.GetPhysicalPath(file);
                if(raster){
                    if(!System.IO.File.Exists(source)||new System.IO.FileInfo(source).Length>262144||
                        asset.passCount!=1||asset.name.StartsWith("Hidden/",StringComparison.Ordinal))return null;
                    string body=System.IO.File.ReadAllText(source);
                    if(!body.Contains("UnityObjectToClipPos")&&!body.Contains("TransformObjectToHClip")&&
                        !body.Contains("UNITY_MATRIX_MVP"))return null;
                    var kinds=new Dictionary<string,string>(StringComparer.Ordinal);
                    for(int i=0;i<asset.GetPropertyCount();i++){
                        var kind=asset.GetPropertyType(i);
                        kinds[asset.GetPropertyName(i)]=kind switch {
                            ShaderPropertyType.Texture=>asset.GetPropertyTextureDimension(i)==TextureDimension.Tex2D?"texture":"unsupported",
                            ShaderPropertyType.Color=>"color",
                            ShaderPropertyType.Float or ShaderPropertyType.Range or ShaderPropertyType.Vector=>"value",
                            _=>"unsupported"
                        };
                    }
                    shader=PanelShader.ReadSurface("sg"+shaders.Count,body,QualitySettings.activeColorSpace,kinds);
                }else{
                    if(System.IO.File.Exists(source)&&new System.IO.FileInfo(source).Length<=2*1024*1024&&
                        System.IO.File.ReadAllText(source).Contains("UniversalFullscreenSubTarget"))return null;
                    shader=new PanelShader("sg"+shaders.Count,file,false,null,true);
                }
            }catch(Exception error){
                report.Warn("PS171",path,asset.name+" uses the fallback material. "+error.Message);
                return null;
            }
            spatialPrograms[asset]=shader;
            shaders.Add(shader);
            if(shader.forward||shader.indirect||shader.axes||shader.mainLight||shader.sunRadiance)assets.forward=true;
            report.Warn("PS170",path,asset.name+" translated to a Lens "+(shader.forward?"forward-lit":"unlit")+
                " mesh material. Compare lighting, texture filtering and precision in Preview."+
                (shader.shadowSample?" Main-light shadow attenuation samples the Lens receiver at the current pixel. Check the shadow strength and edges.":""));
            return shader;
        }

        void CaptureSpatialMaterial(Material mat,string path)
        {
            if(!mat||!mat.shader||assets.graphMaterials.ContainsKey(mat))return;
            var shader=SpatialProgram(mat.shader,path);
            if(shader==null)return;
            if(shader.tangent)assets.tangentMaterials.Add(mat);
            if(shader.colors)assets.colorMaterials.Add(mat);
            assets.panelMaterials.Add(mat);
            assets.graphMaterials[mat]=shader;
            if(!paints.TryGetValue(mat,out int id)){
                var surface=assets.Surface(mat,path);
                id=(int)surface["materialId"];
                paints[mat]=id;
                paintTable[id.ToString()]=surface;
            }
            SpatialState((JObject)paintTable[id.ToString()],mat,shader);
        }

        static void SpatialState(JObject source,Material mat,PanelShader shader)
        {
            source["meshShader"]=shader.id;
            source["shader"]=mat.shader.name;
            source["lit"]=shader.forward;
            if(mat.shaderKeywords.Length>0)source["keywords"]=new JArray(mat.shaderKeywords);
            int Read(string name,int fallback)=>shader.overrideSurface&&mat.HasProperty(name)?(int)mat.GetFloat(name):fallback;
            bool alpha=Read("_Surface",shader.transparent?1:0)!=0;
            int blend=Read("_Blend",shader.blend);
            bool keep=Read("_BlendModePreserveSpecular",shader.preserve?1:0)!=0;
            source["transparent"]=alpha;
            source["blend"]=blend;
            source["preserve"]=keep;
            source["cull"]=Read("_Cull",shader.face);
            source["zwrite"]=Read("_ZWriteControl",shader.zwrite);
            source["ztest"]=Read("_ZTest",shader.ztest);
        }

        // A script may instantiate an unassigned shader or swap one onto
        // a renderer. Use a fresh material to obtain Unity's own defaults.
        void GraphDefaults(Shader asset,PanelShader program,JObject description)
        {
            string tint="_Color",image="_MainTex";
            for(int i=0;i<asset.GetPropertyCount();i++){
                var flags=asset.GetPropertyFlags(i);
                if((flags&ShaderPropertyFlags.MainColor)!=0)tint=asset.GetPropertyName(i);
                if((flags&ShaderPropertyFlags.MainTexture)!=0)image=asset.GetPropertyName(i);
            }
            description["mainColor"]=tint;
            description["mainTexture"]=image;
            if(data["materialOps"]==null)return;
            var blank=new Material(asset){hideFlags=HideFlags.HideAndDontSave};
            try{
                var state=new JObject();
                if(program.mesh)SpatialState(state,blank,program);
                else{
                    state["transparent"]=true;
                    if(blank.shaderKeywords.Length>0)state["keywords"]=new JArray(blank.shaderKeywords);
                }
                CollectParameters(blank,state,new[]{program});
                description["defaults"]=state;
            }finally{UnityEngine.Object.DestroyImmediate(blank);}
        }

        IEnumerable<PanelShader> MaterialPrograms(Shader shader)
        {
            if(spatialPrograms.TryGetValue(shader,out var spatial)&&spatial!=null)yield return spatial;
            foreach(var entry in panelPrograms)
                if(entry.Key.Item1==shader&&entry.Value!=null)yield return entry.Value;
        }
        void DropSpatial(PanelShader program,string message)
        {
            foreach(var key in spatialPrograms.Where(p=>p.Value==program).Select(p=>p.Key).ToArray()){
                foreach(var mat in paints.Keys.Where(m=>m.shader==key).ToArray()){
                    if(panelPrograms.Any(p=>p.Key.Item1==key&&p.Value!=null)){
                        var source=(JObject)paintTable[paints[mat].ToString()];
                        source.Remove("meshShader");
                        continue;
                    }
                    paintTable.Remove(paints[mat].ToString());
                    paints.Remove(mat);assets.panelMaterials.Remove(mat);
                }
                report.Warn("PS171",key.name,"Using the fallback material. "+message);
                spatialPrograms[key]=null;
            }
        }
    }

    internal sealed partial class AssetCompiler
    {
        internal readonly Dictionary<Material,PanelShader> graphMaterials=new Dictionary<Material,PanelShader>();

        // A property block is not enumerable. Probe the slots actually
        // consumed by the renderer, retaining separate names even if a
        // built-in shader would treat them as aliases.
        void SpatialBlock(JObject values,MaterialPropertyBlock block,Material[] materials)
        {
            foreach(var mat in materials){
                if(!mat||!graphMaterials.TryGetValue(mat,out var shader))continue;
                foreach(var input in shader.inputs){
                    var name=input.key;
                    var key="@"+name;
                    switch(input.kind){
                        case "normal":case "texture":
                            if(!block.HasTexture(name))break;
                            var tex=block.GetTexture(name);
                            if(tex is Texture2D||tex is RenderTexture)
                                values[key]=input.kind=="normal"?FlowTexture(tex):TextureId(tex);
                            break;
                        case "color":
                            if(block.HasColor(name))values[key]=V(block.GetColor(name));
                            break;
                        case "value":case "tiling":
                            if(input.width==1){
                                if(block.HasFloat(name))values[key]=block.GetFloat(name);
                            }else if(block.HasVector(name)){
                                var v=block.GetVector(name);
                                values[key]=new JArray(v.x,v.y,v.z,v.w);
                            }
                            break;
                    }
                }
            }
        }
    }
}
