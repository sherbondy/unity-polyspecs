using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Renderer-wide and indexed blocks have different lifetimes. A nonempty
    // indexed block supersedes the renderer block for that entire slot.
    internal sealed partial class AssetCompiler
    {
        static readonly string[] BlockColors={"_Color","_BaseColor","_MainColor","_EmissionColor","_SpecColor","_EdgeColor","_RimColor",
            "_ThumbColor","_FingerColor_1","_FingerColor_2","_FingerColor_3","_FingerColor_4"};
        static readonly string[] BlockScalars={"_Metallic","_Glossiness","_GlossMapScale","_Smoothness","_BumpScale","_OcclusionStrength",
            "_Cutoff","_AlphaClip","_SmoothnessTextureChannel","_SpecularHighlights","_EnvironmentReflections","_RimPower","_EdgeHighlightPower","_FadeSize","_FadeStart","_NoiseScale","_NoiseStrength"};
        static readonly string[] BlockImages={"_MainTex","_BaseMap","_EmissionMap","_BumpMap","_MetallicGlossMap","_OcclusionMap"};
        internal void CaptureBlocks(JObject record,Renderer renderer)
        {
            if(record["parts"] is not JArray parts||parts.Count==0||!renderer.HasPropertyBlock())return;
            var block=new MaterialPropertyBlock();
            var materials=graphMaterials.Count==0?null:renderer.sharedMaterials;
            JObject Read()
            {
                if(block.isEmpty)return null;
                var values=new JObject();
                if(materials!=null)SpatialBlock(values,block,materials);
                foreach(string key in BlockColors){
                    if(!block.HasColor(key))continue;
                    values["@"+key]=V(block.GetColor(key));
                    if(key=="_BaseColor"||key=="_Color"||key=="_MainColor")values["color"]=values["@"+key];
                }
                foreach(string key in BlockScalars)
                    if(block.HasFloat(key)){
                        float x=block.GetFloat(key);
                        if(key=="_Smoothness"||key=="_Glossiness"||key=="_GlossMapScale"){
                            values["@"+key]=x;
                            values["roughness"]=1-x;
                        }
                        else values[key=="_Metallic"?"metallic":"@"+key]=x;
                    }
                foreach(var key in new[]{"_FadeCenter","_FadeScale"}){
                    if(!block.HasVector(key))continue;
                    var value=block.GetVector(key);
                    values["@"+key]=new JArray(value.x,value.y,value.z,value.w);
                }
                foreach(string key in BlockImages){
                    if(!block.HasTexture(key))continue;
                    var image=block.GetTexture(key);
                    if(!image||image is not Texture2D&&image is not RenderTexture)continue;
                    bool data=key=="_BumpMap"||key=="_MetallicGlossMap"||key=="_OcclusionMap";
                    var id=TextureId(image,data&&image is Texture2D);
                    if(data)textureInfo[id]["filter"]=(int)image.filterMode;
                    values["@"+key]=id;
                    if(key=="_MainTex"||key=="_BaseMap")values["texture"]=id;
                    if(key=="_BumpMap")normalMapped=true;
                }
                return values;
            }
            renderer.GetPropertyBlock(block);
            var global=Read();
            if(global!=null)record["block"]=global;
            var indexed=new JObject();
            int count=renderer.sharedMaterials.Length;
            for(int i=0;i<count;i++){
                renderer.GetPropertyBlock(block,i);
                var fields=Read();
                if(fields!=null)indexed[i.ToString()]=fields;
            }
            if(indexed.Count!=0)record["indexed"]=indexed;
            for(int i=0;i<parts.Count;i++){
                var part=parts[i];
                if((bool?)part["lit"]!=true||(bool?)part["basicForward"]==true)continue;
                var values=(JObject)indexed[((int?)part["slot"]??i).ToString()]??global;
                if(values!=null&&(values["@_BumpMap"]!=null||values["@_MetallicGlossMap"]!=null||values["@_OcclusionMap"]!=null||
                    values["@_AlphaClip"]!=null||values["@_EmissionMap"]!=null)){
                    mapped=true;part["pbr"]=true;
                }
            }
        }
    }

    // Compare value fields without serializing the full material at 30 Hz.
    // A changed program, map or keyword needs a fresh asset snapshot.
    internal struct LiveSurface
    {
        internal Color tint,emission;
        internal Vector4 uv;
        internal float metallic,roughness,bump,occlusion,cutoff;
        Shader shader;
        Texture main,normal,metal,ao,glow;
        int flags;
        bool lit;
        struct Highlight
        {
            internal bool hand,rim;
            internal Color edge,d0,d1,d2,d3,d4;
            internal Vector4 center,scale;
            internal float power,start,width,grain,frequency;
            internal bool Same(Highlight b)=>hand==b.hand&&rim==b.rim&&edge==b.edge&&d0==b.d0&&d1==b.d1&&d2==b.d2&&d3==b.d3&&d4==b.d4&&
                center==b.center&&scale==b.scale&&power==b.power&&start==b.start&&width==b.width&&grain==b.grain&&frequency==b.frequency;
            internal JObject Values(){
                if(!hand)return new JObject{{"@_RimColor",V(edge)},{"@_RimPower",power}};
                return new JObject{
                    {"@_EdgeColor",V(edge)},{"@_EdgeHighlightPower",power},{"@_ThumbColor",V(d0)},
                    {"@_FingerColor_1",V(d1)},{"@_FingerColor_2",V(d2)},{"@_FingerColor_3",V(d3)},{"@_FingerColor_4",V(d4)},
                    {"@_FadeCenter",new JArray(center.x,center.y,center.z,center.w)},
                    {"@_FadeScale",new JArray(scale.x,scale.y,scale.z,scale.w)},
                    {"@_FadeStart",start},{"@_FadeSize",width},{"@_NoiseScale",frequency},{"@_NoiseStrength",grain}};
            }
        }
        Highlight ink;
        static readonly int Mask=Shader.PropertyToID("_CombinedFingerIndexHighlightMask"),
            Edge=Shader.PropertyToID("_EdgeColor"),Power=Shader.PropertyToID("_EdgeHighlightPower"),
            MainColor=Shader.PropertyToID("_MainColor"),Rim=Shader.PropertyToID("_RimColor"),RimPower=Shader.PropertyToID("_RimPower"),
            D0=Shader.PropertyToID("_ThumbColor"),D1=Shader.PropertyToID("_FingerColor_1"),D2=Shader.PropertyToID("_FingerColor_2"),
            D3=Shader.PropertyToID("_FingerColor_3"),D4=Shader.PropertyToID("_FingerColor_4"),
            Start=Shader.PropertyToID("_FadeStart"),Width=Shader.PropertyToID("_FadeSize"),
            Strength=Shader.PropertyToID("_NoiseStrength"),Frequency=Shader.PropertyToID("_NoiseScale");
        static readonly int BaseColor=Shader.PropertyToID("_BaseColor"),ColorId=Shader.PropertyToID("_Color"),
            BaseMap=Shader.PropertyToID("_BaseMap"),MainTex=Shader.PropertyToID("_MainTex"),
            Metal=Shader.PropertyToID("_Metallic"),Gloss=Shader.PropertyToID("_Glossiness"),GlossScale=Shader.PropertyToID("_GlossMapScale"),
            Smooth=Shader.PropertyToID("_Smoothness"),Bump=Shader.PropertyToID("_BumpScale"),Occlusion=Shader.PropertyToID("_OcclusionStrength"),
            Cutoff=Shader.PropertyToID("_Cutoff"),Emission=Shader.PropertyToID("_EmissionColor"),
            BumpMap=Shader.PropertyToID("_BumpMap"),OcclusionMap=Shader.PropertyToID("_OcclusionMap"),
            MetalMap=Shader.PropertyToID("_MetallicGlossMap"),GlowMap=Shader.PropertyToID("_EmissionMap");
        internal static LiveSurface Read(Material mat,MaterialPropertyBlock block)
        {
            var state=new LiveSurface{tint=Color.white,uv=new Vector4(1,1,0,0),roughness=.7f,bump=1,occlusion=1,cutoff=.5f,emission=Color.black};
            if(!mat)return state;
            state.shader=mat.shader;
            bool overrides=block!=null&&!block.isEmpty;
            float Scalar(int key,float fallback)=>overrides&&block.HasFloat(key)?block.GetFloat(key):mat.HasProperty(key)?mat.GetFloat(key):fallback;
            Texture Image(int key)=>overrides&&block.HasTexture(key)?block.GetTexture(key):mat.HasProperty(key)?mat.GetTexture(key):null;
            Color Tint(int id)=>overrides&&block.HasColor(id)?block.GetColor(id):mat.HasProperty(id)?mat.GetColor(id):Color.white;
            Vector4 Vector(string prop)=>overrides&&block.HasVector(prop)?block.GetVector(prop):mat.HasProperty(prop)?mat.GetVector(prop):default;
            bool hand=mat.HasProperty(Mask)&&mat.HasProperty(Edge);
            int color=hand?MainColor:mat.HasProperty(BaseColor)?BaseColor:ColorId;
            state.tint=Tint(color);
            if(hand){
                state.main=Image(Mask);
                state.ink=new Highlight{
                    hand=true,edge=Tint(Edge),d0=Tint(D0),d1=Tint(D1),d2=Tint(D2),d3=Tint(D3),d4=Tint(D4),
                    power=Scalar(Power,3),center=Vector("_FadeCenter"),scale=Vector("_FadeScale"),
                    start=Scalar(Start,0),width=Scalar(Width,0),grain=Scalar(Strength,0),frequency=Scalar(Frequency,0)
                };
                return state;
            }
            if(mat.HasProperty(Rim)&&mat.HasProperty(RimPower))
                state.ink=new Highlight{rim=true,edge=Tint(Rim),power=Scalar(RimPower,3)};
            int key=mat.HasProperty(BaseMap)?BaseMap:MainTex;
            if(mat.HasProperty(key)){
                state.main=Image(key);
                var tiling=mat.GetTextureScale(key);var offset=mat.GetTextureOffset(key);
                state.uv=new Vector4(tiling.x,tiling.y,offset.x,offset.y);
            }
            state.lit=mat.HasProperty(Metal)||mat.HasProperty(Smooth)||mat.HasProperty(Gloss);
            if(!state.lit)return state;
            state.normal=Image(BumpMap);state.ao=Image(OcclusionMap);state.metal=Image(MetalMap);state.glow=Image(GlowMap);
            bool glow=mat.IsKeywordEnabled("_EMISSION");
            bool albedo=mat.IsKeywordEnabled("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");
            state.flags=(glow?1:0)|(albedo?2:0)|(mat.IsKeywordEnabled("_NORMALMAP")?4:0)|
                (mat.IsKeywordEnabled("_METALLICSPECGLOSSMAP")||mat.IsKeywordEnabled("_METALLICGLOSSMAP")?8:0)|
                (mat.IsKeywordEnabled("_OCCLUSIONMAP")?16:0)|(mat.IsKeywordEnabled("_ALPHATEST_ON")?32:0)|
                (mat.IsKeywordEnabled("_SPECULARHIGHLIGHTS_OFF")?64:0)|(mat.IsKeywordEnabled("_ENVIRONMENTREFLECTIONS_OFF")?128:0)|
                (mat.renderQueue>=3000?256:0);
            state.metallic=Scalar(Metal,0);
            bool scale=albedo||mat.IsKeywordEnabled("_METALLICGLOSSMAP")||mat.IsKeywordEnabled("_METALLICSPECGLOSSMAP");
            state.roughness=1-Scalar(mat.HasProperty(Smooth)?Smooth:scale&&mat.HasProperty(GlossScale)?GlossScale:Gloss,.3f);
            state.bump=Scalar(Bump,1);state.occlusion=Scalar(Occlusion,1);state.cutoff=Scalar(Cutoff,.5f);
            bool animated=glow&&overrides&&block.HasColor(Emission);
            if(glow&&mat.HasProperty(Emission)){
                state.emission=animated?block.GetColor(Emission):mat.GetColor(Emission);
                if(animated&&QualitySettings.activeColorSpace==ColorSpace.Linear)state.emission=state.emission.linear;
            }
            return state;
        }
        internal bool SameLayout(LiveSurface old)=>shader==old.shader&&flags==old.flags&&lit==old.lit&&main==old.main&&
            normal==old.normal&&metal==old.metal&&ao==old.ao&&glow==old.glow;
        internal bool SameValues(LiveSurface old)=>uv==old.uv&&metallic==old.metallic&&roughness==old.roughness&&
            emission==old.emission&&bump==old.bump&&occlusion==old.occlusion&&cutoff==old.cutoff&&ink.Same(old.ink);
        internal JArray Row()
        {
            var row=new JArray(new JArray(uv.x,uv.y,uv.z,uv.w),metallic,roughness,bump,occlusion,cutoff,V(emission));
            if(ink.hand||ink.rim)row.Add(ink.Values());
            return row;
        }
    }
}
