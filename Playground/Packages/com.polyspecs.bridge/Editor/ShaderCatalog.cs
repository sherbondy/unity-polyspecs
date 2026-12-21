using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        internal bool IncludeKeywordSpace;
        // Index order is part of LocalKeyword equality. Record Unity's
        // keyword table, including overrides and dynamic branches.
        internal static JArray ShaderKeywords(LocalKeywordSpace space)
        {
            var table=new JArray();
            foreach(var key in space.keywords)
                table.Add(new JArray(key.name,(int)key.type,(key.isOverridable?1:0)|(key.isDynamic?2:0)));
            return table;
        }
        static readonly string[] ShaderTags={
            "RenderType","Queue","RenderPipeline","PreviewType","IgnoreProjector","DisableBatching",
            "CanUseSpriteAtlas","ForceNoShadowCasting","PerformanceChecks","UniversalMaterialType"
        };

        string[] ReplacementTags;
        internal void CaptureReplacementTags(System.Collections.Generic.IEnumerable<string> literalTags)
        {
            var keys=new System.Collections.Generic.SortedSet<string>(ShaderTags,System.StringComparer.Ordinal);
            keys.UnionWith(literalTags);
            ReplacementTags=new string[keys.Count];keys.CopyTo(ReplacementTags);
        }
        JObject MaterialTags(Material material)
        {
            var tags=new JObject();
            foreach(var key in ReplacementTags??ShaderTags){
                string value=material.GetTag(key,false,"");
                if(!string.IsNullOrEmpty(value))tags[key.ToLowerInvariant()]=value;
            }
            return tags;
        }

        // Snapshot the selected platform's shader metadata, independently
        // from the single Lens surface that can actually be drawn.
        void IncludeShaderInfo(JObject catalog,Shader shader)
        {
            if(!shader||catalog[shader.name]!=null)return;
            var properties=new JArray();
            for(int i=0;i<shader.GetPropertyCount();i++){
                var kind=shader.GetPropertyType(i);
                var row=new JArray(shader.GetPropertyName(i),(int)kind,(int)shader.GetPropertyFlags(i),
                    shader.GetPropertyDescription(i));
                switch(kind){
                    case ShaderPropertyType.Range:
                        var limits=shader.GetPropertyRangeLimits(i);
                        row.Add(shader.GetPropertyDefaultFloatValue(i));row.Add(limits.x);row.Add(limits.y);
                        break;
                    case ShaderPropertyType.Float:
                        row.Add(shader.GetPropertyDefaultFloatValue(i));
                        break;
                    case ShaderPropertyType.Color:
                    case ShaderPropertyType.Vector:
                        var value=shader.GetPropertyDefaultVectorValue(i);
                        row.Add(value.x);row.Add(value.y);row.Add(value.z);row.Add(value.w);
                        break;
                    case ShaderPropertyType.Texture:
                        row.Add((int)shader.GetPropertyTextureDimension(i));
                        row.Add(shader.GetPropertyTextureDefaultName(i));break;
                }
                properties.Add(row);
            }
            var preview=new Material(shader){hideFlags=HideFlags.HideAndDontSave};
            try{
                var passes=new JArray();
                for(int i=0;i<preview.passCount;i++)passes.Add(preview.GetPassName(i));
                var lightMode=preview.passCount==0?"":shader.FindPassTagValue(0,new ShaderTagId("LightMode")).name;
                JArray subs=null;
                if(ReplacementTags!=null){
                    subs=new JArray();
                    for(int i=0;i<shader.subshaderCount;i++){
                        var tags=new JObject();
                        foreach(var key in ReplacementTags){
                            string value=shader.FindSubshaderTagValue(i,new ShaderTagId(key)).name;
                            if(!string.IsNullOrEmpty(value))tags[key.ToLowerInvariant()]=value;
                        }
                        subs.Add(tags);
                    }
                }
                var descriptor=new JObject{
                    {"main",string.IsNullOrEmpty(lightMode)?"srpdefaultunlit":lightMode.ToLowerInvariant()},
                    {"queue",shader.renderQueue},{"passes",passes},{"tags",MaterialTags(preview)},
                    {"textures",new JArray(preview.GetTexturePropertyNames())},{"props",properties},
                    {"gi",(int)preview.globalIlluminationFlags}
                };
                if(IncludeKeywordSpace)descriptor["keywords"]=ShaderKeywords(shader.keywordSpace);
                if(subs!=null)descriptor["subshaders"]=subs;
                catalog[shader.name]=descriptor;
            }finally{UnityEngine.Object.DestroyImmediate(preview);}
        }
        void IncludeMaterialInfo(JObject entry,Material material)
        {
            entry["tags"]=MaterialTags(material);
            if(material.enableInstancing)entry["instanced"]=true;
            if(material.doubleSidedGI)entry["doubleSided"]=true;
            entry["gi"]=(int)material.globalIlluminationFlags;
            var disabled=new JArray();
            for(int i=0;i<material.passCount;i++){
                string pass=material.GetPassName(i);
                if(!string.IsNullOrEmpty(pass)&&!material.GetShaderPassEnabled(pass))disabled.Add(pass);
            }
            foreach(string key in new[]{"SRPDefaultUnlit","UniversalForward","UniversalForwardOnly","Universal2D"})
                if(!material.GetShaderPassEnabled(key))disabled.Add(key);
            if(disabled.Count>0)entry["disabled"]=disabled;
        }
    }
}
