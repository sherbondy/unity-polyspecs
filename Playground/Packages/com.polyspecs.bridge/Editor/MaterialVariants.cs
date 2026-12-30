using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        static JObject DistanceInputs(Material m)
        {
            var values=new JObject();
            foreach(string name in new[]{"_GradientScale","_ScaleRatioA","_WeightNormal","_WeightBold","_FaceDilate",
                "_OutlineWidth","_OutlineSoftness","_Sharpness","_UnderlayOffsetX","_UnderlayOffsetY",
                "_UnderlaySoftness","_UnderlayDilate","_ScaleRatioC","_TextureWidth","_TextureHeight"})
                if(m.HasProperty(name))values["@"+name]=m.GetFloat(name);
            foreach(string name in new[]{"_FaceColor","_OutlineColor","_UnderlayColor"})
                if(m.HasProperty(name))values["@"+name]=V(m.GetColor(name));
            return values;
        }
        JArray TexelSize(Material material,int id,string key)
        {
            int width,height;
            if(packedSurfaces.TryGetValue(id,out var surface)&&
               key==(material.HasProperty("_BaseMap")?"_BaseMap":"_MainTex")){
                // A failed packing attempt falls back to native text and
                // has no exported texture to expose through the material.
                if(surface["texture"]?.Value<string>() is not string image)return null;
                var packed=textureInfo[image];
                width=packed["width"].Value<int>();
                height=packed["height"].Value<int>();
            }else{
                var texture=material.GetTexture(key);
                if(!texture)return null;
                width=texture.width;
                height=texture.height;
            }
            return width>0&&height>0?new JArray(1f/width,1f/height,width,height):null;
        }

        // Keep disabled textures out of static builds. A C# program that
        // switches shader variants can turn a previously unused map on.
        internal void VariantInputs(JObject doc,bool change,bool info,bool lookup,bool readValues,bool readTextures,bool checksum,Shader[] lookups=null)
        {
            var defaults=new JObject();
            var schemas=new JObject();
            var slots=new JObject();
            var catalog=info?new JObject():null;
            void Include(Shader shader)
            {
                if(!shader||schemas[shader.name]!=null)return;
                if(info)IncludeShaderInfo(catalog,shader);
                if(ForwardSurface(shader))forward=true;
                var schema=new JObject();
                var named=new JArray();
                for(int i=0;i<shader.GetPropertyCount();i++){
                    var key=shader.GetPropertyName(i);
                    var kind=shader.GetPropertyType(i);
                    // Preserve main property flags and the active channel defaults even
                    // when the game never calls the full shader reflection API.
                    if(!info){
                        var flags=shader.GetPropertyFlags(i)&(ShaderPropertyFlags.MainColor|ShaderPropertyFlags.MainTexture);
                        var row=new JArray(key,(int)kind,(int)flags,"");
                        if((key=="_GlossMapScale"||key=="_Glossiness"||key=="_Smoothness")&&
                            (kind==ShaderPropertyType.Float||kind==ShaderPropertyType.Range)){
                            row.Add(shader.GetPropertyDefaultFloatValue(i));
                            named.Add(row);
                        }else if(kind==ShaderPropertyType.Color&&(flags!=0||key=="_Color"||key=="_BaseColor"||key=="_MainColor")){
                            var c=shader.GetPropertyDefaultVectorValue(i);
                            row.Add(c.x);row.Add(c.y);row.Add(c.z);row.Add(c.w);
                            named.Add(row);
                        }else if(flags!=0)named.Add(row);
                    }
                    schema[key]=kind switch{
                        ShaderPropertyType.Color or ShaderPropertyType.Vector=>"v",
                        ShaderPropertyType.Texture=>"t",
                        ShaderPropertyType.Int=>"i",
                        _=>"f"
                    };
                    if(kind==ShaderPropertyType.Texture){
                        if((shader.GetPropertyFlags(i)&ShaderPropertyFlags.NoScaleOffset)==0)schema[key+"_ST"]="v";
                        schema[key+"_TexelSize"]="v";
                    }
                }
                schemas[shader.name]=schema;
                if(named.Count>0)slots[shader.name]=named;
            }
            if(lookups!=null)foreach(var shader in lookups)Include(shader);
            foreach(var pair in materialIds){
                var m=pair.Key;
                if(!m||!m.shader)continue;
                var shader=m.shader.name;
                Include(m.shader);
                var entry=new JObject{{"shader",shader},{"queue",m.renderQueue},{"keywords",new JArray(m.shaderKeywords)}};
                if(info)IncludeMaterialInfo(entry,m);
                if(DistanceField(m))entry["distanceField"]=true;
                if(checksum)entry["checksum"]=m.ComputeCRC();
                defaults[pair.Value.ToString()]=entry;
                // A script can read shader properties even when the rendering
                // path does not consume them. Keep the authored slot types.
                // Capture secondary texture bytes only if a texture is read.
                var values=new JObject();
                if(readValues){
                    for(int i=0;i<m.shader.GetPropertyCount();i++){
                        var key=m.shader.GetPropertyName(i);
                        if(!m.HasProperty(key))continue;
                        var id="@"+key;
                        switch(m.shader.GetPropertyType(i)){
                            case ShaderPropertyType.Texture:
                                if(readTextures&&key!=(m.HasProperty("_BaseMap")?"_BaseMap":"_MainTex")&&m.GetTexture(key) is Texture2D tex)
                                    values[id]=TextureId(tex);
                                var offset=m.GetTextureOffset(key);var scale=m.GetTextureScale(key);
                                values[id+"_ST"]=new JArray(scale.x,scale.y,offset.x,offset.y);
                                if(TexelSize(m,pair.Value,key) is JArray dimensions)values[id+"_TexelSize"]=dimensions;
                                break;
                            case ShaderPropertyType.Color:values[id]=V(m.GetColor(key));break;
                            case ShaderPropertyType.Vector:
                                var v=m.GetVector(key);
                                values[id]=new JArray(v.x,v.y,v.z,v.w);break;
                            case ShaderPropertyType.Int:values["$i"+id]=m.GetInteger(key);break;
                            default:values[id]=m.GetFloat(key);break;
                        }
                    }
                }
                if(values.HasValues)entry["values"]=values;
                if(shader!="Standard"&&shader!="Universal Render Pipeline/Lit"&&shader!="Universal Render Pipeline/Simple Lit"&&!ForwardSurface(m.shader))continue;
                entry["values"]=values;
                foreach(string name in new[]{"_BumpMap","_MetallicGlossMap","_OcclusionMap","_EmissionMap","_BumpScale",
                    "_OcclusionStrength","_EmissionColor","_Cutoff","_AlphaClip","_SpecularHighlights","_EnvironmentReflections",
                    "_SmoothnessTextureChannel","_SpecColor","_SpecGlossMap","_Metallic","_Smoothness","_Glossiness","_GlossMapScale",
                    "_Color","_BaseColor","_MainTex","_BaseMap"}){
                    if(!m.HasProperty(name))continue;
                    if(!change)continue;
                    if(name.EndsWith("Map",StringComparison.Ordinal)&&name!="_BaseMap"){
                        if(m.GetTexture(name) is Texture2D tex){
                            bool data=name!="_EmissionMap"&&name!="_SpecGlossMap";
                            string id=TextureId(tex,data);
                            if(data)textureInfo[id]["filter"]=(int)tex.filterMode;
                            values["@"+name]=id;
                        }
                    }
                    else if(name=="_EmissionColor"||name=="_SpecColor")values["@"+name]=V(m.GetColor(name));
                    else if(name=="_BumpScale"||name=="_OcclusionStrength"||name=="_Cutoff"||
                        name=="_Glossiness"||name=="_GlossMapScale"||name=="_Smoothness")
                        values["@"+name]=m.GetFloat(name);
                }
            }
            if(info&&lookup){
                foreach(string name in new[]{"Standard","Hidden/Internal-Colored","Unlit/Color","Unlit/Texture","Unlit/Transparent",
                    "Unlit/Transparent Cutout","UI/Default","Sprites/Default","Universal Render Pipeline/Unlit",
                    "Universal Render Pipeline/Lit","Universal Render Pipeline/Simple Lit"})Include(Shader.Find(name));
            }
            if(info)doc["shaderInfo"]=catalog;
            if(schemas.Count>0)doc["materialSchemas"]=schemas;
            if(slots.Count>0)doc["materialSlots"]=slots;
            if(defaults.Count>0){
                // Shaders can author reciprocal fade ranges with an infinite
                // lane. Keep those numbers distinct from string labels and
                // leave the scene-wide finite transform check in place.
                foreach(var prop in defaults.Properties()){
                    var entry=(JObject)prop.Value;
                    if(!(entry["values"] is JObject values))continue;
                    JArray specials=null;
                    void Capture(string key,int lane,JToken token){
                        if(token.Type!=JTokenType.Float)return;
                        float value=token.Value<float>();
                        if(float.IsFinite(value))return;
                        if(specials==null)entry["numericLanes"]=specials=new JArray();
                        specials.Add(new JArray(key,lane,float.IsNaN(value)?0:value>0?1:-1));
                        token.Replace(new JValue(0));
                    }
                    foreach(var descriptor in values.Properties()){
                        if(descriptor.Value is JArray lanes){
                            for(int k=0;k<lanes.Count;k++)Capture(descriptor.Name,k,lanes[k]);
                        }else Capture(descriptor.Name,-1,descriptor.Value);
                    }
                }
                doc["materialDefaults"]=defaults;
            }
            if(change){forward=true;mapped=true;normalMapped=true;transparentLit=true;}
        }
    }
}
