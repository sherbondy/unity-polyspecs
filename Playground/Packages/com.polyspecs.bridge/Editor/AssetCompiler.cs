using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // The authoring asset is never reimported or modified. MeshData also
    // handles meshes imported without Read/Write enabled in the player.
    internal sealed class AssetCompiler
    {
        public readonly JObject meshes=new JObject(), textures=new JObject();
        public readonly Dictionary<string,byte[]> sounds=new Dictionary<string,byte[]>();
        readonly Dictionary<Mesh,List<(int sub,string id)>> meshCache=new Dictionary<Mesh,List<(int,string)>>();
        public readonly JArray sprites=new JArray();
        public readonly JObject textureInfo=new JObject();
        internal readonly Dictionary<Sprite,int> spriteCache=new Dictionary<Sprite,int>();
        readonly Dictionary<Material,int> materialIds=new Dictionary<Material,int>();
        readonly Dictionary<Texture,string> textureCache=new Dictionary<Texture,string>();
        readonly Dictionary<AudioClip,string> audioCache=new Dictionary<AudioClip,string>();
        readonly BuildReport report;
        readonly int limit;
        internal int Limit=>limit;
        internal AssetCompiler(BuildReport report,int limit) { this.report=report;this.limit=Mathf.Clamp(limit,32,2048); }

        static void Check(float v)
        {
            if(!float.IsFinite(v)||Mathf.Abs(v)>1e8)throw new InvalidDataException("Invalid vertex coordinate");
        }
        static ushort Q(float value,float min,float range)=>range<1e-12f?(ushort)0:
            (ushort)Mathf.Clamp(Mathf.RoundToInt((value-min)/range*65535f),0,65535);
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
        string Store(string name,Vector3[] p,Vector3[] n,Vector2[] uv,ushort[] ix,JObject skin=null)
        {
            if(ix.Length==0 || ix.Length%3!=0 || ix.Any(x=>x>=p.Length))throw new InvalidDataException("Invalid triangle indices.");
            var vertices=Pack(p,n,uv);
            var bytes=new byte[ix.Length*2];
            Buffer.BlockCopy(ix,0,bytes,0,bytes.Length);
            string id=Hash(vertices).Substring(0,16)+Hash(bytes).Substring(0,16);
            if(skin!=null)id+=SkinData.Digest(skin);
            if(meshes[id]==null)
            {
                meshes[id]=new JObject{{"v",Convert.ToBase64String(vertices)},{"i",Convert.ToBase64String(bytes)}};
                if(skin!=null)meshes[id]["skin"]=skin;
                report.meshes++;
                report.triangles+=ix.Length/3;
                report.assets["mesh/"+name+"/"+id.Substring(0,8)+id.Substring(16,8)]=vertices.Length+bytes.Length+(skin==null?0:p.Length*12+((JArray)skin["inverse"]).Count*64);
            }
            return id;
        }

        public JArray MeshParts(Mesh mesh,Material[] materials,string path,bool dynamic=false,SkinData skin=null)
        {
            var parts=new JArray();
            if(!mesh||mesh.vertexCount==0){report.Warn("PS101",path,"Mesh has no vertices.");return parts;}
            Material Mat(int sub)=>materials.Length==0?null:materials[Math.Min(sub,materials.Length-1)];
            if(!dynamic&&meshCache.TryGetValue(mesh,out var existing)){
                foreach(var item in existing){
                    var surface=Surface(Mat(item.sub),path);surface["mesh"]=item.id;parts.Add(surface);
                }
                return parts;
            }
            var chunks=new List<(int,string)>();
            using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var m=data[0];
            using var positions=new NativeArray<Vector3>(m.vertexCount,Allocator.Temp);
            using var normals=new NativeArray<Vector3>(m.vertexCount,Allocator.Temp);
            using var uvs=new NativeArray<Vector2>(m.vertexCount,Allocator.Temp);
            m.GetVertices(positions);
            if(m.HasVertexAttribute(VertexAttribute.Normal))m.GetNormals(normals);
            if(m.HasVertexAttribute(VertexAttribute.TexCoord0))m.GetUVs(0,uvs);
            for(int sub=0;sub<m.subMeshCount;sub++)
            {
                var desc=m.GetSubMesh(sub);
                if(desc.indexCount==0)continue;
                if(desc.topology!=MeshTopology.Triangles){report.Error("PS102",path,"Triangulate lines, quads and points before export.");continue;}
                var surface=Surface(Mat(sub),path);
                using var indices=new NativeArray<int>(desc.indexCount,Allocator.Temp);
                m.GetIndices(indices,sub,true);
                var source=new List<int>();
                var map=new Dictionary<int,ushort>();
                var p=new List<Vector3>();var n=new List<Vector3>();var uv=new List<Vector2>();var ix=new List<ushort>();
                void Flush()
                {
                    string id=Store(mesh.name+"-"+sub,p.ToArray(),n.ToArray(),uv.ToArray(),ix.ToArray(),skin?.Slice(source));
                    var part=(JObject)surface.DeepClone();part["mesh"]=id;parts.Add(part);
                    chunks.Add((sub,id));
                    p.Clear();n.Clear();uv.Clear();ix.Clear();map.Clear();source.Clear();
                }
                for(int j=0;j<indices.Length;j++)
                {
                    if(j%3==0&&p.Count>65532)Flush();
                    int idx=indices[j];
                    if(!map.TryGetValue(idx,out var local))
                    {
                        local=(ushort)p.Count;map[idx]=local;
                        if(skin!=null)source.Add(idx);
                        p.Add(positions[idx]);n.Add(normals[idx]);uv.Add(uvs[idx]);
                    }
                    ix.Add(local);
                }
                if(ix.Count>0)Flush();
            }
            if(!dynamic)meshCache[mesh]=chunks;
            return parts;
        }
        public JObject Surface(Material mat,string path)
        {
            Color color=Color.white;
            bool lit=false;
            Texture texture=null;
            float metallic=0,roughness=.7f;
            if(!mat||!mat.shader)
                report.Warn("PS106",path,"Missing material or shader. Using an unlit white surface.");
            else
            {
                string shader=mat.shader.name;
                lit=shader=="Standard"||shader.EndsWith("/Lit",StringComparison.Ordinal)||shader.EndsWith("/Simple Lit",StringComparison.Ordinal);
                if(!lit&&!shader.Contains("Unlit")&&!shader.Contains("Sprite"))
                    report.Warn("PS103",path,"Shader "+shader+" reduced to unlit base color and texture.");
                if(mat.HasProperty("_BaseColor"))color=mat.GetColor("_BaseColor");
                else if(mat.HasProperty("_Color"))color=mat.GetColor("_Color");
                if(mat.HasProperty("_BaseMap"))texture=mat.GetTexture("_BaseMap");
                else if(mat.HasProperty("_MainTex"))texture=mat.GetTexture("_MainTex");
                if(mat.HasProperty("_Metallic"))metallic=mat.GetFloat("_Metallic");
                if(mat.HasProperty("_Smoothness"))roughness=1-mat.GetFloat("_Smoothness");
                if((mat.IsKeywordEnabled("_NORMALMAP")&&mat.HasProperty("_BumpMap")&&mat.GetTexture("_BumpMap"))||
                    (mat.IsKeywordEnabled("_EMISSION")&&mat.HasProperty("_EmissionColor")&&mat.GetColor("_EmissionColor").maxColorComponent>0))
                    report.Warn("PS104",path,"Normal and emissive maps are omitted.");
            }
            var r=new JObject{{"color",V(color)},{"lit",lit},{"metallic",metallic},{"roughness",roughness}};
            if(mat){
                if(!materialIds.TryGetValue(mat,out int index))materialIds.Add(mat,index=materialIds.Count);
                r["materialId"]=index;
                r["name"]=mat.name;
                if(mat.shader&&mat.shader.name=="PolySpecs/Unlit Pointer")r["overlay"]=true;
            }
            if(texture && texture!=Texture2D.whiteTexture)
            {
                r["texture"]=TextureId(texture);
                string prop=mat.HasProperty("_BaseMap")?"_BaseMap":"_MainTex";
                var tiling=mat.GetTextureScale(prop);var offset=mat.GetTextureOffset(prop);
                if(tiling!=Vector2.one||offset!=Vector2.zero)r["uv"]=new JArray(tiling.x,tiling.y,offset.x,offset.y);
            }
            if(mat&&((mat.HasProperty("_Surface")&&mat.GetFloat("_Surface")>.5f)||
               (mat.HasProperty("_Mode")&&mat.GetFloat("_Mode")>1)||mat.renderQueue>=3000)){
                r["transparent"]=true;
                if(lit)report.Warn("PS105",path,"Transparent surfaces use unlit alpha blending.");
            }
            return r;
        }
        public string TextureId(Texture t)
        {
            if(textureCache.TryGetValue(t,out string key))return key;
            float factor=Mathf.Min(1,(float)limit/Mathf.Max(t.width,t.height));
            int w=Math.Max(1,Mathf.RoundToInt(t.width*factor)), h=Math.Max(1,Mathf.RoundToInt(t.height*factor));
            var old=RenderTexture.active;
            var target=RenderTexture.GetTemporary(w,h,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
            var copy=new Texture2D(w,h,TextureFormat.RGBA32,false);
            try
            {
                Graphics.Blit(t,target);RenderTexture.active=target;
                copy.ReadPixels(new Rect(0,0,w,h),0,0);copy.Apply();
                byte[] bytes=copy.EncodeToPNG();
                key=Hash(bytes).Substring(0,24);
                if(textures[key]==null)
                {
                    textures[key]=Convert.ToBase64String(bytes);
                    textureInfo[key]=new JObject{{"name",t.name},{"width",w},{"height",h},
                        {"sourceWidth",t.width},{"sourceHeight",t.height},{"wrap",(int)t.wrapMode},{"filter",(int)t.filterMode}};
                    report.assets["texture/"+t.name+"/"+key.Substring(0,8)]=bytes.Length;
                    report.textures++;
                }
                textureCache.Add(t,key);return key;
            }
            finally { RenderTexture.active=old;RenderTexture.ReleaseTemporary(target);Object.DestroyImmediate(copy); }
        }
        public int SpriteId(Sprite sprite)
        {
            if(!sprite)return -1;
            if(spriteCache.TryGetValue(sprite,out int index))return index;
            var points=sprite.vertices.Select(x=>(Vector3)x).ToArray();
            var id=Store(sprite.name,points,Enumerable.Repeat(Vector3.back,points.Length).ToArray(),sprite.uv,sprite.triangles);
            var rect=sprite.rect;
            index=sprites.Count;
            sprites.Add(new JObject{{"name",sprite.name},{"mesh",id},{"texture",TextureId(sprite.texture)},
                {"center",V(sprite.bounds.center)},{"size",V(sprite.bounds.size)},{"ppu",sprite.pixelsPerUnit},
                {"pivot",V(sprite.pivot)},{"rect",new JArray(rect.x,rect.y,rect.width,rect.height)}});
            spriteCache.Add(sprite,index);
            return index;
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
        public JArray RawImage(UnityEngine.UI.RawImage raw)
        {
            var parts=Quad(raw.rectTransform.rect,raw.color);
            var uv=raw.uvRect;
            parts[0]["uv"]=new JArray(uv.width,uv.height,uv.x,uv.y);
            if(raw.texture)parts[0]["texture"]=TextureId(raw.texture);
            return parts;
        }
        public JArray Quad(Rect r,Color c, Sprite sprite=null)
        {
            var uv=sprite ? UnityEngine.Sprites.DataUtility.GetOuterUV(sprite):new Vector4(0,0,1,1);
            var p=new[]{new Vector3(r.xMin,r.yMin),new Vector3(r.xMin,r.yMax),new Vector3(r.xMax,r.yMax),new Vector3(r.xMax,r.yMin)};
            var id=Store("Quad",p,Enumerable.Repeat(Vector3.back,4).ToArray(),new[]{new Vector2(uv.x,uv.y),new Vector2(uv.x,uv.w),new Vector2(uv.z,uv.w),new Vector2(uv.z,uv.y)},new ushort[]{0,1,2,0,2,3});
            var part=new JObject{{"mesh",id},{"color",V(c)}};
            if(sprite)part["texture"]=TextureId(sprite.texture);
            return new JArray(part);
        }

        public string Sound(AudioClip clip)
        {
            if(!clip)return null;
            if(audioCache.TryGetValue(clip,out var key))return key;
            if(clip.samples<=0 || clip.channels<=0 || (long)clip.samples*clip.channels>32000000)
                throw new InvalidDataException("Audio clip is empty or too large. Trim "+clip.name+" before export.");
            var input=new float[clip.samples*clip.channels];
            if(!clip.GetData(input,0))throw new InvalidDataException("Enable Decompress On Load for "+clip.name);
            int hz=Math.Min(clip.frequency,24000);
            int frames=(int)((long)clip.samples*hz/clip.frequency);
            using var stream=new MemoryStream();
            using var writer=new BinaryWriter(stream);
            writer.Write(0x46464952);writer.Write(36+2*frames);writer.Write(0x45564157);writer.Write(0x20746d66);
            writer.Write(16);writer.Write((short)1);writer.Write((short)1);writer.Write(hz);writer.Write(2*hz);
            writer.Write((short)2);writer.Write((short)16);writer.Write(0x61746164);writer.Write(2*frames);
            for(int i=0;i<frames;i++) {
                int first=(int)((long)i*clip.frequency/hz)*clip.channels;
                int next=(int)((long)(i+1)*clip.frequency/hz)*clip.channels;
                float sum=0;for(int j=first;j<next;j++)sum+=input[j];
                writer.Write((short)Mathf.RoundToInt(Mathf.Clamp(sum/(next-first),-1,1)*32767));
            }
            var bytes=stream.ToArray();
            key=Hash(bytes).Substring(0,20);
            sounds[key]=bytes;audioCache[clip]=key;
            report.assets["audio/"+clip.name+"/"+key]=bytes.Length;
            return key;
        }
    }
}
