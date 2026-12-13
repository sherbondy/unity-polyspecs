using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        // Keep the tangent stream optional. The native position/normal/UV
        // codec and all consumers that read its eight channels stay intact.
        internal bool forward, mapped, normalMapped;
        static bool UsesBump(Material m)=>m&&m.IsKeywordEnabled("_NORMALMAP")&&
            m.HasProperty("_BumpMap")&&m.GetTexture("_BumpMap");

        internal static byte[] TangentFrame(List<Vector3> p,List<Vector3> normals,List<Vector2> uv,
            List<ushort> indices,List<int> original,NativeArray<Vector4> tangents)
        {
            int count=p.Count;
            bool supplied=tangents.Length!=0;
            var axes=supplied?null:new Vector3[count];
            var secondary=supplied?null:new Vector3[count];
            if(!supplied){
                for(int f=0;f<indices.Count;f+=3){
                    int a=indices[f],b=indices[f+1],c=indices[f+2];
                    var u=uv[b]-uv[a];var v=uv[c]-uv[a];
                    float det=u.x*v.y-u.y*v.x;
                    if(Mathf.Abs(det)<1e-12f)continue;
                    var ab=p[b]-p[a];var ac=p[c]-p[a];
                    var axis=(ab*v.y-ac*u.y)/det;
                    var bitangent=(ac*u.x-ab*v.x)/det;
                    axes[a]+=axis;axes[b]+=axis;axes[c]+=axis;
                    secondary[a]+=bitangent;secondary[b]+=bitangent;secondary[c]+=bitangent;
                }
            }
            var output=new byte[count*4];
            byte Signed(float value)=>unchecked((byte)(sbyte)Mathf.RoundToInt(Mathf.Clamp(value,-1,1)*127));
            for(int i=0;i<count;i++){
                var n=normals[i].normalized;
                if(n.sqrMagnitude<.5f)n=Vector3.forward;
                var authored=supplied?tangents[original[i]]:default;
                Vector3 u=supplied?(Vector3)authored:axes[i];
                u=Vector3.ProjectOnPlane(u,n).normalized;
                if(u.sqrMagnitude<.5f)u=Vector3.Cross(Mathf.Abs(n.y)<.95f?Vector3.up:Vector3.right,n).normalized;
                float sign=supplied?authored.w:Vector3.Dot(Vector3.Cross(n,u),secondary[i]);
                // Preserve Unity space in the file. Reflect Z and reverse
                // handedness together only when constructing the Lens mesh.
                int offset=i*4;
                output[offset]=Signed(u.x);output[offset+1]=Signed(u.y);output[offset+2]=Signed(u.z);
                output[offset+3]=Signed(sign<0?-1:1);
            }
            return output;
        }

        void CaptureMaps(Material mat,JObject part,string path)
        {
            forward=true;
            Texture Read(string key)=>mat.HasProperty(key)?mat.GetTexture(key):null;
            float Scalar(string key,float fallback)=>mat.HasProperty(key)?mat.GetFloat(key):fallback;
            bool Keyword(string key)=>mat.IsKeywordEnabled(key);
            var normal=UsesBump(mat)?Read("_BumpMap"):null;
            bool specular=Keyword("_SPECULAR_SETUP")||Keyword("_SPECGLOSSMAP");
            var metal=!specular&&(Keyword("_METALLICGLOSSMAP")||Keyword("_METALLICSPECGLOSSMAP"))?
                Read("_MetallicGlossMap"):null;
            var occ=Keyword("_OCCLUSIONMAP")||mat.shader.name=="Standard"?Read("_OcclusionMap"):null;
            bool clip=Keyword("_ALPHATEST_ON")||Scalar("_AlphaClip",0)>.5f;
            bool emission=Keyword("_EMISSION")&&mat.HasProperty("_EmissionColor");
            bool fromAlbedo=Keyword("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");
            if(specular||Keyword("_DETAIL_MULX2")||Keyword("_DETAIL_SCALED")||Keyword("_PARALLAXMAP"))
                report.Warn("PS104",path,"The metallic workflow carries the main surface. Inspect specular maps, parallax and secondary detail layers separately.");
            if(Keyword("_SPECULARHIGHLIGHTS_OFF"))part["noHighlights"]=true;
            if(Keyword("_ENVIRONMENTREFLECTIONS_OFF")||Keyword("_GLOSSYREFLECTIONS_OFF"))part["noEnvironment"]=true;
            if(!normal&&!metal&&!occ&&!clip&&!emission&&!fromAlbedo)return;
            mapped=true;
            if(normal)normalMapped=true;
            var properties=new JObject();
            part["pbr"]=true;
            part["values"]=properties;
            void Map(string key,Texture image,bool data)
            {
                if(!image)return;
                if(image is not Texture2D){
                    report.Warn("PS104",path,key+" needs a two-dimensional texture.");
                    return;
                }
                // Color maps and linear data maps must never share the same
                // sRGB readback. Respect independently authored sampler modes.
                var id=TextureId(image,data);
                if(data)textureInfo[id]["filter"]=(int)image.filterMode;
                properties["@"+key]=id;
            }
            Map("_BumpMap",normal,true);Map("_OcclusionMap",occ,true);Map("_MetallicGlossMap",metal,true);
            if(emission)Map("_EmissionMap",Read("_EmissionMap"),false);
            properties["@_BumpScale"]=Scalar("_BumpScale",1);
            properties["@_OcclusionStrength"]=Scalar("_OcclusionStrength",1);
            properties["@_EmissionColor"]=V(emission?mat.GetColor("_EmissionColor"):Color.black);
            properties["@_Cutoff"]=Scalar("_Cutoff",.5f);
            properties["@_AlphaClip"]=clip?1:0;
            properties["@_SmoothnessTextureChannel"]=fromAlbedo?1:0;
            if((metal||fromAlbedo)&&!mat.HasProperty("_Smoothness"))
                part["roughness"]=1-Scalar("_GlossMapScale",1);
        }
    }
}
