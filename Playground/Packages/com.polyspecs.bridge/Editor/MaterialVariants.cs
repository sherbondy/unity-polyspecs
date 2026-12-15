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
        // Keep disabled textures out of static builds. A C# program that
        // switches shader variants can turn a previously unused map on.
        internal void VariantInputs(JObject doc,bool change,bool info,bool lookup,bool readValues,bool readTextures,bool checksum)
        {
            var defaults=new JObject();
            var schemas=new JObject();
            var catalog=info?new JObject():null;
            void Include(Shader shader)
            {
                if(!shader||schemas[shader.name]!=null)return;
                if(info)IncludeShaderInfo(catalog,shader);
                var schema=new JObject();
                for(int i=0;i<shader.GetPropertyCount();i++){
                    var key=shader.GetPropertyName(i);
                    var kind=shader.GetPropertyType(i);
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
            }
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
                                if(key!="_BaseMap"&&key!="_MainTex"&&readTextures&&m.GetTexture(key) is Texture2D tex)
                                    values[id]=TextureId(tex);
                                var offset=m.GetTextureOffset(key);var scale=m.GetTextureScale(key);
                                values[id+"_ST"]=new JArray(scale.x,scale.y,offset.x,offset.y);
                                if(m.GetTexture(key) is Texture t&&t.width>0&&t.height>0)
                                    values[id+"_TexelSize"]=new JArray(1f/t.width,1f/t.height,t.width,t.height);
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
                if(shader!="Standard"&&shader!="Universal Render Pipeline/Lit"&&shader!="Universal Render Pipeline/Simple Lit")continue;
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
                    else if(name=="_BumpScale"||name=="_OcclusionStrength"||name=="_Cutoff")
                        values["@"+name]=m.GetFloat(name);
                }
            }
            if(info&&lookup){
                foreach(string name in new[]{"Standard","Unlit/Color","Unlit/Texture","Unlit/Transparent",
                    "Unlit/Transparent Cutout","UI/Default","Sprites/Default","Universal Render Pipeline/Unlit",
                    "Universal Render Pipeline/Lit","Universal Render Pipeline/Simple Lit"})Include(Shader.Find(name));
            }
            if(info)doc["shaderInfo"]=catalog;
            if(schemas.Count>0)doc["materialSchemas"]=schemas;
            if(defaults.Count>0)doc["materialDefaults"]=defaults;
            if(change){forward=true;mapped=true;normalMapped=true;transparentLit=true;}
        }
    }
}
