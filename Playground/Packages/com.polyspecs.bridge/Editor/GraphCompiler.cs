using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.VFX;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<string,string> graphKeys=new Dictionary<string,string>();

        void Graph(JObject node,VisualEffect fx,string path)
        {
            var clips=(JObject)(data["graphs"]??(data["graphs"]=new JObject()));
            data["particles"]=data["curves"]=true;
            var asset=fx.visualEffectAsset;
            var key=asset?VfxBaker.Key(fx):"none";
            if(!graphKeys.TryGetValue(key,out string index)){
                index="v"+graphKeys.Count;
                graphKeys[key]=index;
                var entry=new JObject();
                clips[index]=entry;
                if(File.Exists(VfxBaker.Manifest(key))&&File.Exists(VfxBaker.Image(key))){
                    try{
                        var image=new Texture2D(2,2,TextureFormat.RGBA32,false){name="Effect "+index,wrapMode=TextureWrapMode.Clamp};
                        try{
                            if(!image.LoadImage(File.ReadAllBytes(VfxBaker.Image(key))))throw new IOException("Invalid cache image.");
                            var meta=JObject.Parse(File.ReadAllText(VfxBaker.Manifest(key)));
                            meta["texture"]=assets.TextureId(image);
                            var warning=(bool)meta["edge"]?" Some frames reach the capture boundary.":"";
                            if((bool?)meta["flow"]==true){
                                var field=new Texture2D(2,2,TextureFormat.RGBA32,false,true){name="Refraction "+index,wrapMode=TextureWrapMode.Clamp};
                                try{
                                    if(!field.LoadImage(File.ReadAllBytes(VfxBaker.Flow(key)))||field.width!=image.width||field.height!=image.height)
                                        throw new IOException("Invalid refraction cache.");
                                    meta["flow"]=assets.FlowTexture(field);
                                    data["captureLayer"]=(int)meta["bound"];
                                    warning+=" Refraction samples the primary panel through the baked sorting layer. Other cameras and overlapping distortions can differ.";
                                }finally{Object.DestroyImmediate(field);}
                            }
                            entry["clip"]=meta;
                            report.Warn("PS155",path,"Baked planar effect. Timing, view-dependent shading and parameter edits are approximate. Output events require the Unity host."+warning);
                        }finally{Object.DestroyImmediate(image);}
                    }catch(Exception ex){report.Warn("PS154",path,"Could not load the baked graph. "+ex.Message);}
                }
                if(entry["clip"]==null)
                    report.Warn("PS154",path,"No visible frame cache for this graph. Only its controls and properties are available. Bake Visual Effects with the project render pipeline active.");
            }
            var values=new JObject();
            var names=new List<VFXExposedProperty>();
            if(asset)asset.GetExposedProperties(names);
            foreach(var p in names){
                var k=p.name;
                if(p.type==typeof(float))values[k]=fx.GetFloat(k);
                if(p.type==typeof(int))values[k]=fx.GetInt(k);
                if(p.type==typeof(uint))values[k]=fx.GetUInt(k);
                if(p.type==typeof(bool))values[k]=fx.GetBool(k)?1:0;
                if(p.type==typeof(Vector2))values[k]=new JObject{{"$v",V(fx.GetVector2(k))}};
                if(p.type==typeof(Vector3))values[k]=new JObject{{"$v",V(fx.GetVector3(k))}};
                if(p.type==typeof(Vector4)){
                    var v=fx.GetVector4(k);
                    values[k]=new JObject{{"$v",new JArray(v.x,v.y,v.z,v.w)}};
                }
                if(typeof(Texture).IsAssignableFrom(p.type)){
                    var tex=fx.GetTexture(k);
                    if(tex is Texture2D||tex is RenderTexture)values[k]=Reference(tex,path);
                    else values[k]=JValue.CreateNull();
                }
            }
            node["graph"]=new JObject{{"key",index},{"enabled",fx.enabled},{"auto",fx.initialEventName=="OnPlay"},
                {"speed",fx.playRate},{"pause",fx.pause},{"values",values},{"seed",fx.startSeed}};
            node["kind"]="VFX.VFXRenderer";
            node["parts"]=new JArray(new JObject{{"color",V(Color.white)},{"transparent",true}});
        }

        bool GraphOutput(Type type,string path)
        {
            for(var t=type;t!=null;t=t.BaseType)if(t.FullName=="UnityEngine.VFX.Utility.VFXOutputEventAbstractHandler"){
                report.Warn("PS156",path,"Graph output events require the Unity host. Skipped "+type.Name+".");
                return true;
            }
            return false;
        }
    }
}
