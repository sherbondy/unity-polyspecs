using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.U2D;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // The authoring asset is never reimported or modified. MeshData also
    // handles meshes imported without Read/Write enabled in the player.
    internal sealed partial class AssetCompiler
    {
        internal Action<Type> AssetType;
        public readonly JObject meshes=new JObject(), textures=new JObject();
        internal readonly Dictionary<string,VideoSource> videos=new Dictionary<string,VideoSource>();
        public readonly Dictionary<string,byte[]> sounds=new Dictionary<string,byte[]>();
        readonly Dictionary<(Mesh mesh,bool tangent,bool color),List<(int sub,string id)>> meshCache=new Dictionary<(Mesh,bool,bool),List<(int,string)>>();
        public readonly JArray sprites=new JArray();
        public readonly JObject textureInfo=new JObject();
        internal readonly Dictionary<Sprite,int> spriteCache=new Dictionary<Sprite,int>();
        readonly Dictionary<Material,int> materialIds=new Dictionary<Material,int>();
        // Coverage pages are packed after Surface returns. The Editor font
        // texture is a transient cache and can grow on any glyph request.
        readonly Dictionary<int,JObject> packedSurfaces=new Dictionary<int,JObject>();
        internal bool highlights,fingers,legacyLines,transparentLit,distanceFields,spriteColors;
        readonly Dictionary<Texture,string> linearMasks=new Dictionary<Texture,string>();
        readonly Dictionary<Texture,string> vectorAtlases=new Dictionary<Texture,string>();
        readonly Dictionary<Texture,string> textureCache=new Dictionary<Texture,string>();
        readonly Dictionary<AudioClip,string> audioCache=new Dictionary<AudioClip,string>();
        readonly BuildReport report;
        readonly int limit;
        internal int Limit=>limit;
        readonly bool includeAudio;
        internal PlayerAssetState prepared;
        internal AssetCompiler(BuildReport report,int limit,bool includeAudio=true)
        {this.report=report;this.limit=Mathf.Clamp(limit,32,2048);this.includeAudio=includeAudio;}

        static void Check(float v)
        {
            if(!float.IsFinite(v)||Mathf.Abs(v)>1e8)throw new InvalidDataException("Invalid vertex coordinate");
        }
        static ushort Q(float value,float min,float range)=>range<1e-12f?(ushort)0:
            (ushort)Mathf.Clamp(Mathf.RoundToInt((value-min)/range*65535f),0,65535);
        // An axis split into an even number of cells cannot represent
        // its midpoint on a 65535-step lattice. Test a few slightly wider
        // encoding ranges so common grid spacing and atlas tiles can land
        // on integer codes. Keep the original if the peak error increases.
        // These ranges describe the codec only. Scene bounds are separate.
        static float EncodingRange(float lo,float original,int count,Func<int,float> value)
        {
            if(original<1e-12f||count<=2)return original;
            double best=double.PositiveInfinity;
            float chosen=original;
            foreach(int steps in new[]{65535,65534,65532,65520,65280,65000,64512}){
                float range=steps==65535?original:(float)((double)original*65535/steps);
                if(range>1e8)continue;
                double max=0;
                for(int j=0;j<count;j++){
                    float p=value(j);
                    ushort sample=Q(p,lo,range);
                    var decoded=(float)(lo+range*(sample/65535.0));
                    var native=lo+range*(sample/65535f);
                    max=Math.Max(max,Math.Max(Math.Abs(p-decoded),Math.Abs(p-native)));
                    if(max>=best)break;
                }
                if(max<best){chosen=range;best=max;}
                if(best==0)break;
            }
            return chosen;
        }
        internal static byte[] Pack(Vector3[] positions,Vector3[] normals,Vector2[] uvs)
        {
            if(positions.Length==0||positions.Length>65535||normals.Length!=positions.Length||uvs.Length!=positions.Length)
                throw new InvalidDataException("Mesh parts require 1–65535 vertices and matching normals and UVs.");
            var lo=positions[0];var hi=lo;var uvLo=uvs[0];var uvHi=uvLo;
            for(int i=0;i<positions.Length;i++)
            {
                var p=positions[i];var uv=uvs[i];
                Check(p.x);Check(p.y);Check(p.z);Check(uv.x);Check(uv.y);
                lo=Vector3.Min(lo,p);hi=Vector3.Max(hi,p);
                uvLo=Vector2.Min(uvLo,uv);uvHi=Vector2.Max(uvHi,uv);
            }
            var size=hi-lo;var uvSize=uvHi-uvLo;
            size.x=EncodingRange(lo.x,size.x,positions.Length,i=>positions[i].x);
            size.y=EncodingRange(lo.y,size.y,positions.Length,i=>positions[i].y);
            size.z=EncodingRange(lo.z,size.z,positions.Length,i=>positions[i].z);
            uvSize.x=EncodingRange(uvLo.x,uvSize.x,uvs.Length,i=>uvs[i].x);
            uvSize.y=EncodingRange(uvLo.y,uvSize.y,uvs.Length,i=>uvs[i].y);
            using var ms=new MemoryStream(40+14*positions.Length);
            using var w=new BinaryWriter(ms);
            foreach(float f in new[]{lo.x,lo.y,lo.z,uvLo.x,uvLo.y,size.x,size.y,size.z,uvSize.x,uvSize.y}){Check(f);w.Write(f);}
            for(int i=0;i<positions.Length;i++)
            {
                var p=positions[i];var n=normals[i].normalized;var uv=uvs[i];
                Check(n.x);Check(n.y);Check(n.z);
                w.Write(Q(p.x,lo.x,size.x));w.Write(Q(p.y,lo.y,size.y));w.Write(Q(p.z,lo.z,size.z));
                w.Write((sbyte)Mathf.RoundToInt(n.x*127));w.Write((sbyte)Mathf.RoundToInt(n.y*127));w.Write((sbyte)Mathf.RoundToInt(n.z*127));w.Write((byte)0);
                w.Write(Q(uv.x,uvLo.x,uvSize.x));w.Write(Q(uv.y,uvLo.y,uvSize.y));
            }
            return ms.ToArray();
        }
        internal static int PrimitiveWidth(MeshTopology mode)=>mode switch {
            MeshTopology.Triangles=>3,MeshTopology.Quads=>4,MeshTopology.Lines=>2,
            MeshTopology.LineStrip=>1,MeshTopology.Points=>1,_=>0
        };

        string Store(string name,Vector3[] p,Vector3[] n,Vector2[] uv,ushort[] ix,JObject skin=null,JObject morph=null,byte[] tangent=null,byte[] colors=null,byte[] secondary=null,MeshTopology topology=MeshTopology.Triangles)
        {
            int width=PrimitiveWidth(topology);
            if(width==0||topology==MeshTopology.Quads||ix.Length==0||ix.Length%width!=0||
               (topology==MeshTopology.LineStrip&&ix.Length<2)||ix.Any(x=>x>=p.Length))
                throw new InvalidDataException("Invalid mesh primitive indices.");
            var vertices=Pack(p,n,uv);
            var bytes=new byte[ix.Length*2];
            Buffer.BlockCopy(ix,0,bytes,0,bytes.Length);
            string id=Hash(vertices).Substring(0,16)+Hash(bytes).Substring(0,16);
            if(topology!=MeshTopology.Triangles)id+="P"+(int)topology;
            if(skin!=null)id+=SkinData.Digest(skin);
            if(morph!=null)id+="B"+SkinData.Digest(morph);
            if(tangent!=null){
                if(tangent.Length!=p.Length*4)throw new InvalidDataException("Tangent count does not match positions.");
                id+="T"+Hash(tangent).Substring(0,16);
            }
            if(colors!=null){
                if(colors.Length!=p.Length*4)throw new InvalidDataException("Color count does not match positions.");
                id+="C"+Hash(colors).Substring(0,16);
            }
            if(secondary!=null){
                if(secondary.Length!=p.Length*8)throw new InvalidDataException("UV1 count does not match positions.");
                id+="U"+Hash(secondary).Substring(0,16);
            }
            if(meshes[id]==null)
            {
                meshes[id]=new JObject{{"v",Convert.ToBase64String(vertices)},{"i",Convert.ToBase64String(bytes)}};
                if(topology!=MeshTopology.Triangles)meshes[id]["mode"]=(int)topology;
                if(skin!=null)meshes[id]["skin"]=skin;
                if(secondary!=null)meshes[id]["uv1"]=Convert.ToBase64String(secondary);
                if(colors!=null)meshes[id]["color32"]=Convert.ToBase64String(colors);
                if(tangent!=null)meshes[id]["tangent"]=Convert.ToBase64String(tangent);
                if(morph!=null){
                    meshes[id]["morph"]=morph;
                    report.assets["morph/"+name+"/"+id.Substring(id.Length-12)]=morph.ToString(Newtonsoft.Json.Formatting.None).Length;
                }
                report.meshes++;
                if(topology==MeshTopology.Triangles)report.triangles+=ix.Length/3;
                report.assets["mesh/"+name+"/"+id.Substring(0,8)+id.Substring(16,8)]=vertices.Length+bytes.Length+(tangent?.Length??0)+(colors?.Length??0)+(secondary?.Length??0)+(skin==null?0:p.Length*12+((JArray)skin["inverse"]).Count*64);
            }
            return id;
        }

        public JArray MeshParts(Mesh mesh,Material[] materials,string path,bool dynamic=false,SkinData skin=null,BlendShapes morph=null,List<int[]> clothVertices=null)
        {
            var clothChunks=clothVertices==null?null:new List<int[]>();
            var parts=new JArray();
            if(!mesh||mesh.vertexCount==0){report.Warn("PS101",path,"Mesh has no vertices.");return parts;}
            Material Mat(int sub)=>materials.Length==0?null:materials[Math.Min(sub,materials.Length-1)];
            // Unity reuses the final submesh for trailing material passes.
            // Keep its vertex/index buffer shared, including split chunks.
            JArray Draw(List<(int sub,string id)> geometry){
                int draws=Math.Max(mesh.subMeshCount,materials.Length);
                int first=0;
                for(int slot=0;slot<draws;slot++){
                    int sub=Math.Min(slot,mesh.subMeshCount-1);
                    JObject appearance=null;
                    // Chunks are appended in submesh order. Walk each once
                    // unless another pass explicitly reuses the submesh.
                    while(first<geometry.Count&&geometry[first].sub<sub)first++;
                    for(int i=first;i<geometry.Count&&geometry[i].sub==sub;i++){
                        var item=geometry[i];
                        if(clothVertices!=null)clothVertices.Add(clothChunks[i]);
                        appearance??=Surface(Mat(slot),path);
                        var part=(JObject)appearance.DeepClone();
                        part["mesh"]=item.id;
                        if(slot!=parts.Count||geometry.Count!=mesh.subMeshCount)part["slot"]=slot;
                        if(slot>=mesh.subMeshCount)part["pass"]=slot-mesh.subMeshCount+1;
                        parts.Add(part);
                    }
                }
                return parts;
            }
            bool withTangent=materials.Any(m=>UsesBump(m)||tangentMaterials.Contains(m));
            bool withColor=materials.Any(colorMaterials.Contains);
            if(!dynamic&&meshCache.TryGetValue((mesh,withTangent,withColor),out var existing))return Draw(existing);
            var chunks=new List<(int,string)>();
            using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var m=data[0];
            using var positions=new NativeArray<Vector3>(m.vertexCount,Allocator.Temp);
            using var normals=new NativeArray<Vector3>(m.vertexCount,Allocator.Temp);
            using var uvs=new NativeArray<Vector2>(m.vertexCount,Allocator.Temp);
            // Keep the secondary channel independent of material tiling and
            // per-renderer atlas transforms. Preserve it after submesh remaps.
            bool uv1=m.HasVertexAttribute(VertexAttribute.TexCoord1);
            using var lightUV=new NativeArray<Vector2>(uv1?m.vertexCount:0,Allocator.Temp);
            if(uv1)m.GetUVs(1,lightUV);
            bool hasTangent=withTangent&&m.HasVertexAttribute(VertexAttribute.Tangent);
            using var tangents=new NativeArray<Vector4>(hasTangent?m.vertexCount:0,Allocator.Temp);
            if(hasTangent)m.GetTangents(tangents);
            bool hasColor=withColor&&m.HasVertexAttribute(VertexAttribute.Color);
            using var colors=new NativeArray<Color32>(hasColor?m.vertexCount:0,Allocator.Temp);
            if(hasColor)m.GetColors(colors);
            m.GetVertices(positions);
            if(m.HasVertexAttribute(VertexAttribute.Normal))m.GetNormals(normals);
            if(m.HasVertexAttribute(VertexAttribute.TexCoord0))m.GetUVs(0,uvs);
            for(int sub=0;sub<m.subMeshCount;sub++)
            {
                var desc=m.GetSubMesh(sub);
                if(desc.indexCount==0)continue;
                int width=PrimitiveWidth(desc.topology);
                if(width==0||desc.indexCount%width!=0){report.Error("PS102",path,"Use complete triangles, quads, lines, line strips or points.");continue;}
                bool strip=desc.topology==MeshTopology.LineStrip;
                if(strip&&desc.indexCount==1)continue;
                var topology=desc.topology==MeshTopology.Quads?MeshTopology.Triangles:desc.topology;
                using var indices=new NativeArray<int>(desc.indexCount,Allocator.Temp);
                m.GetIndices(indices,sub,true);
                var source=new List<int>();
                var map=new Dictionary<int,ushort>();
                var p=new List<Vector3>();var n=new List<Vector3>();var uv=new List<Vector2>();var ix=new List<ushort>();
                void Flush()
                {
                    // A fully referenced mesh that fits a single draw needs
                    // no index remapping. Keep the vertex number stable for
                    // procedural consumers, tangents, skin and blend shapes.
                    if(m.subMeshCount==1&&p.Count==m.vertexCount&&ix.Count==indices.Length){
                        for(int j=0;j<p.Count;j++){
                            p[j]=positions[j];n[j]=normals[j];uv[j]=uvs[j];
                            if(source.Count>0)source[j]=j;
                        }
                        for(int j=0;j<ix.Count;j++)ix[j]=checked((ushort)indices[j]);
                    }
                    // Triangulate only at the draw boundary. Scripts retain the
                    // original four-index faces, base vertex and LOD ranges.
                    var draw=ix;
                    if(desc.topology==MeshTopology.Quads){
                        draw=new List<ushort>(ix.Count/4*6);
                        for(int j=0;j<ix.Count;j+=4){
                            draw.Add(ix[j]);draw.Add(ix[j+1]);draw.Add(ix[j+2]);
                            draw.Add(ix[j]);draw.Add(ix[j+2]);draw.Add(ix[j+3]);
                        }
                    }
                    byte[] tangent=withTangent?TangentFrame(p,n,uv,topology==MeshTopology.Triangles?draw:new List<ushort>(),source,tangents):null;
                    byte[] tint=null;
                    if(withColor){
                        tint=new byte[source.Count*4];
                        for(int i=0;i<source.Count;i++){
                            var c=hasColor?colors[source[i]]:new Color32(255,255,255,255);
                            tint[i*4]=c.r;tint[i*4+1]=c.g;tint[i*4+2]=c.b;tint[i*4+3]=c.a;
                        }
                    }
                    byte[] secondary=null;
                    if(uv1){
                        secondary=new byte[source.Count*8];
                        for(int i=0;i<source.Count;i++){
                            var v=lightUV[source[i]];
                            Check(v.x);Check(v.y);
                            System.Buffers.Binary.BinaryPrimitives.WriteInt32LittleEndian(secondary.AsSpan(i*8),BitConverter.SingleToInt32Bits(v.x));
                            System.Buffers.Binary.BinaryPrimitives.WriteInt32LittleEndian(secondary.AsSpan(i*8+4),BitConverter.SingleToInt32Bits(v.y));
                        }
                    }
                    string id=Store(mesh.name+"-"+sub,p.ToArray(),n.ToArray(),uv.ToArray(),draw.ToArray(),skin?.Slice(source),morph?.Slice(source),tangent,tint,secondary,topology);
                    if(clothChunks!=null)clothChunks.Add(source.ToArray());
                    chunks.Add((sub,id));
                    p.Clear();n.Clear();uv.Clear();ix.Clear();map.Clear();source.Clear();
                }
                void Append(int idx)
                {
                    if(!map.TryGetValue(idx,out var local))
                    {
                        local=(ushort)p.Count;map[idx]=local;
                        if(uv1||skin!=null||morph!=null||withTangent||withColor||clothVertices!=null)source.Add(idx);
                        p.Add(positions[idx]);n.Add(normals[idx]);uv.Add(uvs[idx]);
                    }
                    ix.Add(local);
                }
                for(int j=0;j<indices.Length;j++){
                    if(j%width==0&&p.Count>65535-width){
                        Flush();
                        // Start the next draw at the previous endpoint so the
                        // boundary segment belongs to exactly one line strip.
                        if(strip)Append(indices[j-1]);
                    }
                    Append(indices[j]);
                }
                if(ix.Count>0)Flush();
            }
            if(!dynamic)meshCache[(mesh,withTangent,withColor)]=chunks;
            return Draw(chunks);
        }
        internal readonly HashSet<Material> tangentMaterials=new HashSet<Material>();
        internal readonly HashSet<Material> colorMaterials=new HashSet<Material>();
        internal readonly HashSet<Material> panelMaterials=new HashSet<Material>();
        readonly List<(Material mat,string path,string shader)> reduced=new List<(Material,string,string)>();
        internal void FinishSurfaces()
        {
            foreach(var r in reduced)if(!panelMaterials.Contains(r.mat))
                report.Warn("PS103",r.path,"Shader "+r.shader+" reduced to unlit base color and texture.");
        }
        // Match the material's distance-field contract, independent of its
        // author, shader path or the component supplying the vertex stream.
        internal static bool DistanceField(Material mat)=>mat&&mat.shader&&mat.HasProperty("_MainTex")&&
            mat.HasProperty("_GradientScale")&&mat.HasProperty("_FaceColor")&&mat.HasProperty("_FaceDilate");
        // The XR package supplies a direct Lens overlay. Its material is
        // also used by lines, which do not run a mesh vertex program.
        internal static bool PointerOverlay(Shader shader)=>shader&&shader.name=="PolySpecs/Unlit Pointer"&&
            AssetDatabase.GetAssetPath(shader)=="Packages/com.polyspecs.xr/Runtime/Visuals/Art/UnlitPointer.shader";

        public JObject Surface(Material mat,string path,bool line=false,bool glyphs=false)
        {
            Color color=Color.white;
            bool lit=false,legacy=false,basicForward=false;
            bool hand=mat&&mat.HasProperty("_CombinedFingerIndexHighlightMask")&&mat.HasProperty("_EdgeColor");
            bool rim=mat&&mat.HasProperty("_RimPower")&&mat.HasProperty("_RimColor");
            Texture texture=null;
            float metallic=0,roughness=.7f;
            if(!mat||!mat.shader)
                report.Warn("PS106",path,"Missing material or shader. Using an unlit white surface.");
            else
            {
                string shader=mat.shader.name;
                lit=shader=="Standard"||shader.EndsWith("/Lit",StringComparison.Ordinal)||shader.EndsWith("/Simple Lit",StringComparison.Ordinal);
                if(!lit&&!glyphs&&!line&&!hand&&!rim&&!DistanceField(mat)&&mat.renderQueue<3000&&ForwardSurface(mat.shader)){
                    lit=basicForward=true;
                    if(reportedSurfaces.Add(mat.shader))
                        report.Warn("PS108",path,"Shader "+shader+" uses the Lens forward renderer for its URP metallic surface. Compare lighting, fog and shadows in Preview.");
                }
                if(line&&shader=="Legacy Shaders/Particles/Alpha Blended Premultiply")legacy=legacyLines=true;
                if(!glyphs&&!lit&&!hand&&!rim&&!legacy&&!DistanceField(mat)&&shader!="Hidden/Universal/CoreBlit"&&shader!="PolySpecs/Depth Mask"&&!shader.Contains("Unlit")&&!shader.Contains("Sprite"))
                    reduced.Add((mat,path,shader));
                if(mat.HasProperty("_BaseColor"))color=mat.GetColor("_BaseColor");
                else if(mat.HasProperty("_Color"))color=mat.GetColor("_Color");
                if(mat.HasProperty("_BaseMap"))texture=mat.GetTexture("_BaseMap");
                else if(mat.HasProperty("_MainTex"))texture=mat.GetTexture("_MainTex");
                if(mat.HasProperty("_Metallic"))metallic=mat.GetFloat("_Metallic");
                if(mat.HasProperty("_Smoothness"))roughness=1-mat.GetFloat("_Smoothness");
                else if(mat.HasProperty("_Glossiness"))roughness=1-mat.GetFloat("_Glossiness");
            }
            var r=new JObject{{"color",V(color)},{"lit",lit},{"metallic",metallic},{"roughness",roughness}};
            if(mat){
                if(mat.shader&&mat.shader.name=="Hidden/Universal/CoreBlit")r["copyPass"]=true;
                if(!materialIds.TryGetValue(mat,out int index))materialIds.Add(mat,index=materialIds.Count);
                r["materialId"]=index;
                if(glyphs)packedSurfaces[index]=r;
                r["name"]=mat.name;
                if(DistanceField(mat)){
                    r["distanceField"]=distanceFields=true;r["transparent"]=true;
                    r["values"]=DistanceInputs(mat);
                }
                if(legacy)r["legacyLine"]=true;
                if(basicForward){
                    forward=true;
                    r["basicForward"]=true;
                }else if(lit)CaptureMaps(mat,r,path);
                if(PointerOverlay(mat.shader))r["overlay"]=true;
                if(mat.shader&&(mat.shader.name=="Unlit/DepthOnly"||mat.shader.name=="PolySpecs/Depth Mask"))r["depthOnly"]=true;
                if(hand||rim)
                {
                    highlights=true;
                    r["highlight"]=hand?2:1;
                    var values=new JObject();
                    foreach(var key in new[]{"_ThumbColor","_FingerColor_1","_FingerColor_2","_FingerColor_3","_FingerColor_4","_EdgeColor","_RimColor"})
                        if(mat.HasProperty(key))values["@"+key]=V(mat.GetColor(key));
                    foreach(var key in new[]{"_EdgeHighlightPower","_RimPower"})
                        if(mat.HasProperty(key))values["@"+key]=mat.GetFloat(key);
                    r["values"]=values;
                    if(hand)
                    {
                        if(mat.HasProperty("_MainColor"))r["color"]=V(mat.GetColor("_MainColor"));
                        var mask=mat.GetTexture("_CombinedFingerIndexHighlightMask");
                        if(mask)r["texture"]=TextureId(mask,true);
                        r["transparent"]=true;
                        // A zero width can become positive through a property block
                        // without changing the shader or resending the scene.
                        if(mat.HasProperty("_FadeCenter")&&mat.HasProperty("_FadeScale")&&
                            mat.HasProperty("_FadeSize")&&mat.HasProperty("_FadeStart")){
                            fingers=true;
                            r["falloff"]=true;
                            r["linear"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                            int indexColor=mat.shader.FindPropertyIndex("_MainColor");
                            if(indexColor>=0&&(mat.shader.GetPropertyFlags(indexColor)&ShaderPropertyFlags.HDR)!=0)r["hdr"]=true;
                            r["vectors"]=new JArray("@_FadeCenter","@_FadeScale");
                            foreach(string prop in new[]{"_FadeCenter","_FadeScale"}){
                                var value=mat.GetVector(prop);
                                values["@"+prop]=new JArray(value.x,value.y,value.z,value.w);
                            }
                            foreach(string prop in new[]{"_FadeStart","_FadeSize","_NoiseScale","_NoiseStrength"})
                                if(mat.HasProperty(prop))values["@"+prop]=mat.GetFloat(prop);
                        }else if(mat.HasProperty("_NoiseScale")||mat.HasProperty("_FadeCenter"))
                            report.Warn("PS168",path,"The wrist fade needs a center, scale, start and size. This hand uses the finger mask and edge only.");
                    }
                    texture=null;
                }
            }
            if(!glyphs&&texture&&texture!=Texture2D.whiteTexture)
            {
                r["texture"]=TextureId(texture);
                string prop=mat.HasProperty("_BaseMap")?"_BaseMap":"_MainTex";
                var tiling=mat.GetTextureScale(prop);var offset=mat.GetTextureOffset(prop);
                if(tiling!=Vector2.one||offset!=Vector2.zero)r["uv"]=new JArray(tiling.x,tiling.y,offset.x,offset.y);
            }
            if(mat&&((mat.HasProperty("_Surface")&&mat.GetFloat("_Surface")>.5f)||
               (mat.HasProperty("_Mode")&&mat.GetFloat("_Mode")>1)||mat.renderQueue>=3000)){
                r["transparent"]=true;
                if(lit){
                    transparentLit=true;
                    int blend=mat.HasProperty("_Blend")?(int)mat.GetFloat("_Blend"):0;
                    if(mat.IsKeywordEnabled("_ALPHAPREMULTIPLY_ON"))blend=1;
                    if(blend!=0)r["blend"]=blend;
                    if(blend!=0||mat.HasProperty("_ZWrite")&&mat.GetFloat("_ZWrite")!=0)
                        report.Warn("PS105",path,"Check translucent edges against the target background. Blend order, highlights and translucent depth writes can differ.");
                }
            }
            return r;
        }
        public string TextureId(Texture t)=>TextureId(t,false);
        internal string FlowTexture(Texture t)
        {
            var id=TextureId(t,true);
            textureInfo[id]["filter"]=(int)FilterMode.Bilinear;
            return id;
        }
        // A filter lookup can be a single texel high. Reducing the whole
        // atlas would combine unrelated paints and texture swatches.
        internal string VectorAtlas(Texture2D image)
        {
            var id=TextureId(image,false,true);
            textureInfo[id]["filter"]=(int)FilterMode.Bilinear;
            textureInfo[id]["wrap"]=(int)TextureWrapMode.Clamp;
            return id;
        }
        string TextureId(Texture t,bool linearMask,bool vectorAtlas=false)
        {
            bool empty=false;
            if(prepared!=null&&t is Texture2D input)t=prepared.Source(input,out empty);
            if(t)AssetType?.Invoke(t.GetType());
            var cache=vectorAtlas?vectorAtlases:linearMask?linearMasks:textureCache;
            if(cache.TryGetValue(t,out string key))return key;
            if(t is Cubemap cube)return CubeId(cube);
            if(t is RenderTexture rt){
                bool faces=rt.dimension==TextureDimension.Cube;
                if(faces)CubeAssets=true;
                if(faces&&(rt.width!=rt.height||rt.width>1024||rt.antiAliasing!=1))
                    report.Error("PS450",rt.name,"Use a single-sample cubemap with square faces up to 1024 pixels.");
                else if(!faces&&rt.dimension!=TextureDimension.Tex2D||rt.volumeDepth!=1||rt.enableRandomWrite)
                    report.Error("PS184",rt.name,"Use a 2D color RenderTexture or a square cube target without random writes. Array and volume attachments need adaptation.");
                else if(rt.width>1024||rt.height>1024||rt.useMipMap||rt.antiAliasing!=1||rt.bindTextureMS||
                        rt.format!=RenderTextureFormat.ARGB32&&rt.format!=RenderTextureFormat.Default&&rt.format!=RenderTextureFormat.BGRA32)
                    report.Warn("PS178",rt.name,"Lens color targets display the base level with 8-bit channels up to 1024 per edge. Mips are addressable for copies and readback. Verify size and sampling in Preview.");
                if(textureCache.TryGetValue(rt,out key))return key;
                key="rt"+textureCache.Count;
                textureCache.Add(rt,key);
                textureInfo[key]=new JObject{{"name",rt.name},{"target",true},{"width",rt.width},{"height",rt.height},
                    {"sourceWidth",rt.width},{"sourceHeight",rt.height},{"filter",(int)rt.filterMode},{"wrap",(int)rt.wrapMode},
                    {"depth",rt.depth},{"format",(int)rt.format},{"sRGB",rt.sRGB},{"graphicsFormat",(int)rt.graphicsFormat},
                    {"depthStencilFormat",(int)rt.depthStencilFormat},{"dimension",(int)rt.dimension},{"volumeDepth",rt.volumeDepth},
                    {"useMipMap",rt.useMipMap},{"mipmapCount",rt.mipmapCount},{"mipCount",rt.descriptor.mipCount},
                    {"autoGenerateMips",rt.autoGenerateMips},{"antiAliasing",rt.antiAliasing},
                    {"useDynamicScale",rt.useDynamicScale},{"bindTextureMS",rt.bindTextureMS},{"enableRandomWrite",rt.enableRandomWrite}};
                if(rt is CustomRenderTexture custom)collectCustom?.Invoke(custom,key);
                return key;
            }
            // A linear N² x N texture stores exact coordinates in a color
            // cube. Reducing the edge would scramble slice boundaries and
            // break ColorLookup.ValidateLUT, even when a script assigns it
            // after export. It still counts against the signed byte budget.
            bool lookup=!vectorAtlas&&t is Texture2D strip&&!strip.isDataSRGB&&t.height>=16&&
                t.height<=65&&t.width==t.height*t.height;
            bool raw=linearMask||lookup;
            float factor=lookup||vectorAtlas?1:Mathf.Min(1,(float)limit/Mathf.Max(t.width,t.height));
            int w=Math.Max(1,Mathf.RoundToInt(t.width*factor)), h=Math.Max(1,Mathf.RoundToInt(t.height*factor));
            var old=RenderTexture.active;
            var target=RenderTexture.GetTemporary(w,h,0,RenderTextureFormat.ARGB32,raw?RenderTextureReadWrite.Linear:RenderTextureReadWrite.sRGB);
            var copy=new Texture2D(w,h,TextureFormat.RGBA32,false,raw);
            try
            {
                Graphics.Blit(t,target);RenderTexture.active=target;
                copy.ReadPixels(new Rect(0,0,w,h),0,0);copy.Apply();
                // Alpha-only maps carry coverage. GPU readback can leave
                // their unused RGB channels black. Restore white so these
                // masks also sample correctly with ordinary vertex tint.
                if(t is Texture2D alpha&&alpha.format==TextureFormat.Alpha8){
                    var pixels=copy.GetRawTextureData<Color32>();
                    for(int i=0;i<pixels.Length;i++)pixels[i]=new Color32(255,255,255,pixels[i].a);
                    copy.Apply(false);
                }
                byte[] bytes=copy.EncodeToPNG();
                // Share compressed images, never mutable Unity object identity.
                // Two initially empty atlases may receive completely different
                // contents after Awake. Sampler state is per texture as well.
                string imageKey=Hash(bytes).Substring(0,24);
                key=textureInfo[imageKey]==null?imageKey:imageKey+"-"+textureInfo.Count;
                if(textures[imageKey]==null)
                {
                    textures[imageKey]=Convert.ToBase64String(bytes);
                    report.assets["texture/"+t.name+"/"+imageKey.Substring(0,8)]=bytes.Length;
                    report.textures++;
                }
                var info=new JObject{{"name",t.name},{"width",w},{"height",h},
                    {"sourceWidth",t.width},{"sourceHeight",t.height},{"wrap",(int)t.wrapMode},{"filter",linearMask?0:(int)t.filterMode}};
                textureInfo[key]=info;
                if(key!=imageKey)info["image"]=imageKey;
                if(empty){info["sourceWidth"]=0;info["sourceHeight"]=0;}
                if(t is Texture2D image){
                    info["format"]=(int)image.format;
                    info["mipmapCount"]=image.mipmapCount;
                    info["sRGB"]=image.isDataSRGB;
                    info["graphicsFormat"]=(int)image.graphicsFormat;
                    if(image.isReadable)info["readable"]=true;
                    if(image.wrapModeU!=image.wrapMode)info["wrapU"]=(int)image.wrapModeU;
                    if(image.wrapModeV!=image.wrapMode)info["wrapV"]=(int)image.wrapModeV;
                    if(image.wrapModeW!=image.wrapMode)info["wrapW"]=(int)image.wrapModeW;
                    if(image.anisoLevel!=1)info["anisoLevel"]=image.anisoLevel;
                    if(image.mipMapBias!=0)info["mipMapBias"]=image.mipMapBias;
                    if(image.alphaIsTransparency)info["alphaIsTransparency"]=true;
                    if(image.streamingMipmaps){
                        info["streamingMipmaps"]=true;
                        info["streamingMipmapsPriority"]=image.streamingMipmapsPriority;
                    }
                    if(image.ignoreMipmapLimit)info["ignoreMipmapLimit"]=true;
                    if(image.vtOnly)info["vtOnly"]=true;
                    if(!string.IsNullOrEmpty(image.mipmapLimitGroup))info["mipmapLimitGroup"]=image.mipmapLimitGroup;
                }
                cache.Add(t,key);return key;
            }
            finally { RenderTexture.active=old;RenderTexture.ReleaseTemporary(target);Object.DestroyImmediate(copy); }
        }
        // Secondary sprite textures use the same UVs as the packed base
        // sprite. Only capture masks for projects that actually sample them.
        internal void SpriteMasks(bool normal=false)
        {
            foreach(var pair in spriteCache)
            {
                var sprite=pair.Key;
                if(!sprite)continue;
                int count=sprite.GetSecondaryTextureCount();
                if(count==0)continue;
                var items=new SecondarySpriteTexture[count];
                sprite.GetSecondaryTextures(items);
                foreach(var item in items)if(item.texture){
                    if(item.name=="_MaskTex")sprites[pair.Value]["mask"]=TextureId(item.texture);
                    if(normal&&item.name=="_NormalMap")sprites[pair.Value]["normal"]=FlowTexture(item.texture);
                }
            }
        }
        internal void SpriteRects(bool graphics=false)
        {
            foreach(var pair in spriteCache){
                var uv=UnityEngine.Sprites.DataUtility.GetOuterUV(pair.Key);
                var b=pair.Key.border;
                if(graphics){
                    var pad=UnityEngine.Sprites.DataUtility.GetPadding(pair.Key);
                    if(pad!=Vector4.zero)sprites[pair.Value]["padding"]=new JArray(pad.x,pad.y,pad.z,pad.w);
                    if(b!=Vector4.zero){
                        var inner=UnityEngine.Sprites.DataUtility.GetInnerUV(pair.Key);
                        sprites[pair.Value]["inner"]=new JArray(inner.x,inner.y,inner.z,inner.w);
                    }
                }
                if(b!=Vector4.zero)sprites[pair.Value]["border"]=new JArray(b.x,b.y,b.z,b.w);
                sprites[pair.Value]["uv"]=new JArray(uv.z-uv.x,uv.w-uv.y,uv.x,uv.y);
            }
        }
        public int SpriteId(Sprite sprite)
        {
            if(!sprite)return -1;
            if(spriteCache.TryGetValue(sprite,out int index))return index;
            AssetType?.Invoke(sprite.GetType());
            var points=sprite.GetVertexAttribute<Vector3>(VertexAttribute.Position).ToArray();
            var normals=sprite.HasVertexAttribute(VertexAttribute.Normal)
                ?sprite.GetVertexAttribute<Vector3>(VertexAttribute.Normal).ToArray()
                :Enumerable.Repeat(Vector3.back,points.Length).ToArray();
            byte[] colors=null,tangents=null;
            if(sprite.HasVertexAttribute(VertexAttribute.Color)){
                var channel=sprite.GetVertexAttribute<Color32>(VertexAttribute.Color);
                colors=new byte[points.Length*4];
                for(int i=0;i<channel.Length;i++){
                    var c=channel[i];
                    colors[i*4]=c.r;colors[i*4+1]=c.g;colors[i*4+2]=c.b;colors[i*4+3]=c.a;
                }
                spriteColors=true;
            }
            var uv=sprite.uv;
            var indices=sprite.triangles;
            if(sprite.HasVertexAttribute(VertexAttribute.Tangent)){
                var src=sprite.GetVertexAttribute<Vector4>(VertexAttribute.Tangent);
                using var data=new NativeArray<Vector4>(src.Length,Allocator.Temp);
                src.CopyTo(data);
                tangents=TangentFrame(points.ToList(),normals.ToList(),uv.ToList(),indices.ToList(),
                    Enumerable.Range(0,points.Length).ToList(),data);
            }
            JObject skin=null;
            if(sprite.HasVertexAttribute(VertexAttribute.BlendWeight)&&sprite.GetBindPoses().Length>0)
            {
                try{skin=new SkinData(sprite,points.Length).All();}
                catch(Exception ex)when(ex is InvalidDataException||ex is UnityException||ex is InvalidOperationException)
                {report.Warn("PS141",sprite.name,ex.Message+" Using the undeformed sprite.");}
            }
            var id=Store(sprite.name,points,normals,uv,indices,skin,tangent:tangents,colors:colors);
            var rect=sprite.rect;
            index=sprites.Count;
            sprites.Add(new JObject{{"name",sprite.name},{"mesh",id},{"texture",TextureId(sprite.texture)},
                {"center",V(sprite.bounds.center)},{"size",V(sprite.bounds.size)},{"ppu",sprite.pixelsPerUnit},
                {"pivot",V(sprite.pivot)},{"rect",new JArray(rect.x,rect.y,rect.width,rect.height)}});
            if(skin!=null)
            {
                int count=sprite.GetBindPoses().Length;
                sprites[index]["joints"]=count;
                if(skin["collapsed"]!=null)sprites[index]["originJoint"]=true;
                var bones=sprite.GetBones();
                if(bones.Length==count)sprites[index]["boneNames"]=new JArray(bones.Select(b=>b.name));
            }
            spriteCache.Add(sprite,index);
            SpriteObjects(sprite,index);
            SpriteBlendData(sprite,index);
            return index;
        }
        // UI Toolkit paints in a unit rectangle. Keep the sprite's actual
        // triangulation and atlas UVs so rotated and tightly packed entries
        // cannot sample a neighbour. The pivot is in original sprite pixels.
        internal string PanelMesh(Sprite sprite)
        {
            var rect=sprite.rect;
            var pivot=sprite.pivot;
            float ppu=sprite.pixelsPerUnit;
            var points=sprite.vertices.Select(p=>new Vector3(
                (p.x*ppu+pivot.x)/rect.width-.5f,
                (p.y*ppu+pivot.y)/rect.height-.5f,0)).ToArray();
            return Store(sprite.name+" UI",points,Enumerable.Repeat(Vector3.back,points.Length).ToArray(),sprite.uv,sprite.triangles);
        }
        internal void PanelSprites()
        {
            foreach(var pair in spriteCache)
            {
                var sprite=pair.Key;
                var r=sprite.rect;
                if(!sprite.packed&&r.x==0&&r.y==0&&r.width==sprite.texture.width&&r.height==sprite.texture.height)continue;
                sprites[pair.Value]["quad"]=PanelMesh(sprite);
            }
        }
        public JArray SpriteParts(Sprite sprite,Color color)
        {
            int index=SpriteId(sprite);
            if(index<0){
                // Keep an inert slot so a script can assign the first sprite later.
                var placeholder=Quad(new Rect(-.5f,-.5f,1,1),color);
                placeholder[0]["transparent"]=true;
                return placeholder;
            }
            var asset=sprites[index];
            return new JArray(new JObject{{"mesh",(string)asset["mesh"]},{"color",V(color)},
                {"texture",(string)asset["texture"]},{"transparent",true}});
        }
        public JArray Graphic(Mesh mesh,Color color,Texture2D tex)
        {
            if(mesh.vertexCount>65535)throw new InvalidDataException("Simplify tiled UI images to fewer than 65536 vertices.");
            var index=mesh.triangles.Select(i=>checked((ushort)i)).ToArray();
            var normals=Enumerable.Repeat(Vector3.back,mesh.vertexCount).ToArray();
            var part=new JObject{{"mesh",Store(mesh.name,mesh.vertices,normals,mesh.uv,index)},{"color",V(color)}};
            if(tex&&tex!=Texture2D.whiteTexture)part["texture"]=TextureId(tex);
            return new JArray(part);
        }
        public JArray RawImage(UnityEngine.UI.RawImage raw,Rect rect)
        {
            var parts=Quad(rect,raw.color);
            var uv=raw.uvRect;
            parts[0]["uv"]=new JArray(uv.width,uv.height,uv.x,uv.y);
            if(raw.texture)parts[0]["texture"]=TextureId(raw.texture);
            return parts;
        }
        internal string Reticle()
        {
            const int count=32;
            var p=new Vector3[count*2];var uv=new Vector2[p.Length];
            var indices=new ushort[count*6];
            for(int i=0;i<count;i++){
                var a=i*Mathf.PI*2/count;
                var dir=new Vector3(Mathf.Cos(a),Mathf.Sin(a),0);
                int j=i*2,k=(j+2)%p.Length;
                p[j]=dir*.5f;p[j+1]=dir*.34f;
                var triangle=new[]{j,j+1,k,k,j+1,k+1};
                for(int t=0;t<6;t++)indices[i*6+t]=(ushort)triangle[t];
            }
            return Store("Reticle",p,Enumerable.Repeat(Vector3.back,p.Length).ToArray(),uv,indices);
        }
        public JArray Quad(Rect r,Color c, Sprite sprite=null)
        {
            var uv=sprite ? UnityEngine.Sprites.DataUtility.GetOuterUV(sprite):new Vector4(0,0,1,1);
            var p=new[]{new Vector3(r.xMin,r.yMin),new Vector3(r.xMin,r.yMax),new Vector3(r.xMax,r.yMax),new Vector3(r.xMax,r.yMin)};
            var id=Store("Quad",p,Enumerable.Repeat(Vector3.back,4).ToArray(),new[]{new Vector2(uv.x,uv.y),new Vector2(uv.x,uv.w),new Vector2(uv.z,uv.w),new Vector2(uv.z,uv.y)},new ushort[]{0,1,2,2,3,0});
            var part=new JObject{{"mesh",id},{"color",V(c)}};
            if(sprite)part["texture"]=TextureId(sprite.texture);
            return new JArray(part);
        }
    }
}
