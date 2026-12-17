using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    // A Mesh can change every vertex without changing its instance ID. Send
    // each CPU mesh once, even when several filters and overrides share it.
    internal sealed class LiveMeshFeed
    {
        sealed class Source
        {
            internal Mesh mesh;
            internal Hash128 stamp;
            internal bool persistent;
            internal byte[] previous;
        }
        readonly Dictionary<Mesh,int> ids=new Dictionary<Mesh,int>();
        readonly List<Source> entries=new List<Source>();
        internal int Count=>entries.Count;

        internal int Track(Mesh mesh)
        {
            if(ids.TryGetValue(mesh,out var id))return id;
            id=entries.Count;
            entries.Add(new Source{mesh=mesh,stamp=Stamp(mesh),persistent=EditorUtility.IsPersistent(mesh)});
            ids.Add(mesh,id);
            return id;
        }

        // Hash the native buffers before allocating any managed vertex arrays.
        // A descriptor or a baseVertex edit can change the drawing with all
        // the original bytes still present.
        static Hash128 Stamp(Mesh mesh)
        {
            using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var m=data[0];
            var hash=new Hash128();
            var bounds=mesh.bounds;
            hash.Append(ref bounds);
            hash.Append(m.vertexCount);hash.Append((int)m.indexFormat);
            hash.Append(m.vertexBufferCount);hash.Append(m.subMeshCount);
            for(int j=0;j<m.vertexBufferCount;j++){
                hash.Append(m.GetVertexBufferStride(j));
                var bytes=m.GetVertexData<byte>(j);
                if(bytes.Length!=0)hash.Append(bytes);
            }
            var indices=m.GetIndexData<byte>();
            if(indices.Length!=0)hash.Append(indices);
            for(int j=0;j<m.subMeshCount;j++){
                var desc=m.GetSubMesh(j);
                hash.Append(ref desc);
            }
            for(var a=VertexAttribute.Position;a<=VertexAttribute.TexCoord7;a++){
                if(!m.HasVertexAttribute(a))continue;
                hash.Append((int)a);hash.Append((int)m.GetVertexAttributeFormat(a));hash.Append(m.GetVertexAttributeDimension(a));
                hash.Append(m.GetVertexAttributeStream(a));hash.Append(m.GetVertexAttributeOffset(a));
            }
            return hash;
        }

        // Ranges reference the previous accepted frame of this epoch. Coalesce
        // nearby changes so editing a few vertices in a large buffer stays cheap.
        internal static JToken Encode(byte[] next,byte[] prior)
        {
            if(prior==null||prior.Length!=next.Length)return Convert.ToBase64String(next);
            var ranges=new JArray();
            int total=0,start=-1,end=0;
            void Emit()
            {
                int count=end-start;
                ranges.Add(new JArray(start,Convert.ToBase64String(next,start,count)));
                total+=count+16;
                start=-1;
            }
            for(int i=0;i<next.Length;i++){
                if(next[i]==prior[i])continue;
                if(start>=0&&i-end>32)Emit();
                if(ranges.Count>=256||total>next.Length*3/4)return Convert.ToBase64String(next);
                if(start<0)start=i;
                end=i+1;
            }
            if(start>=0)Emit();
            if(total>next.Length*3/4)return Convert.ToBase64String(next);
            return ranges;
        }

        internal JArray Changes(bool audit)
        {
            JArray changes=null;
            for(int i=0;i<entries.Count;i++){
                var entry=entries[i];
                if(!entry.mesh||entry.persistent&&!audit)continue;
                var next=Stamp(entry.mesh);
                if(next==entry.stamp)continue;
                var info=SceneCompiler.ReadEditable(entry.mesh,false,out var bytes);
                var encoded=Encode(bytes,entry.previous);
                changes??=new JArray();
                changes.Add(new JArray(i,info,encoded));
                entry.stamp=next;
                entry.previous=bytes;
            }
            return changes;
        }
    }
}
