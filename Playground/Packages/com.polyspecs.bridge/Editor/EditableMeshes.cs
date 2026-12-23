using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Rendering chunks remap vertex indices and can split a material pass.
    // When scripts read a filter, retain its original numbering once per
    // asset. Set-only procedural generators need no CPU copy of the scene.
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<Mesh,int> editableIds=new Dictionary<Mesh,int>();
        readonly JArray editableMeshes=new JArray();

        void EditableFilters(JArray nodes)
        {
            // A JToken can only have one parent. Reassigning this array
            // after a font or Terrain export may install a detached copy
            // before filters have appended their source geometry.
            data["mutableMeshes"]??=editableMeshes;
            SkinSources(nodes);
            if(!scripts.ReadsFilters)return;
            for(int i=0;i<nodes.Count;i++){
                if(nodes[i]["filter"]==null||!objects[i].TryGetComponent<MeshFilter>(out var filter))continue;
                if(filter.sharedMesh)nodes[i]["filterMesh"]=EditableId(filter.sharedMesh,objects[i].name);
            }
        }

        int EditableId(Mesh mesh,string path)
        {
            if(editableIds.TryGetValue(mesh,out int id))return id;
            id=editableMeshes.Count;
            editableIds.Add(mesh,id);
            try{
                var row=ReadEditable(mesh,scripts.UsesMeshBuffers,out var payload);
                row["bytes"]=Convert.ToBase64String(payload);
                editableMeshes.Add(row);
            }catch(Exception e){
                report.Error("PS174",path,e.Message);
                editableMeshes.Add(JValue.CreateNull());
            }
            return id;
        }

        internal static JObject ReadEditable(Mesh mesh,bool captureBounds,out byte[] payload)
        {
            using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var m=data[0];
            int n=m.vertexCount;
            if(n>262144||m.subMeshCount>1024)
                throw new InvalidOperationException("Split editable meshes above 262,144 vertices or 1,024 submeshes.");
            using var bytes=new MemoryStream();
            using var writer=new BinaryWriter(bytes);
            using var xyz=new NativeArray<Vector3>(n,Allocator.Temp);
            int flags=0;
            var layout=new JArray();
            foreach(var attr in mesh.GetVertexAttributes())
                layout.Add(new JArray((int)attr.attribute,(int)attr.format,attr.dimension,attr.stream));
            if(n>0){
                if(m.HasVertexAttribute(VertexAttribute.Position)){
                    m.GetVertices(xyz);
                    foreach(var p in xyz){writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);}
                }else flags|=1<<11; // Attribute-only buffers are legal on a MeshRenderer.
                if(m.HasVertexAttribute(VertexAttribute.Normal)){
                    flags|=1;
                    m.GetNormals(xyz);
                    foreach(var p in xyz){writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);}
                }
                if(m.HasVertexAttribute(VertexAttribute.Tangent)){
                    flags|=2;
                    using var tangents=new NativeArray<Vector4>(n,Allocator.Temp);
                    m.GetTangents(tangents);
                    foreach(var p in tangents){writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);writer.Write(p.w);}
                }
                if(m.HasVertexAttribute(VertexAttribute.Color)){
                    flags|=4;
                    using var colors=new NativeArray<Color>(n,Allocator.Temp);
                    m.GetColors(colors);
                    foreach(var p in colors){writer.Write(p.r);writer.Write(p.g);writer.Write(p.b);writer.Write(p.a);}
                }
                for(int i=0;i<8;i++){
                    if(!m.HasVertexAttribute(VertexAttribute.TexCoord0+i))continue;
                    flags|=8<<i;
                    int size=m.GetVertexAttributeDimension(VertexAttribute.TexCoord0+i);
                    using var uvs=new NativeArray<Vector4>(n,Allocator.Temp);
                    m.GetUVs(i,uvs);
                    foreach(var p in uvs){
                        writer.Write(p.x);writer.Write(p.y);
                        if(size>=3)writer.Write(p.z);
                        if(size>=4)writer.Write(p.w);
                    }
                }
            }
            var parts=new JArray();
            int total=0;
            for(int j=0;j<m.subMeshCount;j++){
                var sub=m.GetSubMesh(j);
                if(sub.indexCount>0&&sub.topology!=MeshTopology.Triangles&&sub.topology!=MeshTopology.Quads)
                    throw new InvalidOperationException("Use triangles or quads for editable mesh assets.");
                total+=sub.indexCount;
                if(total>1572864)throw new InvalidOperationException("Split the editable mesh into fewer than 524,288 triangles.");
                using var indices=new NativeArray<int>(sub.indexCount,Allocator.Temp);
                if(indices.Length>0)m.GetIndices(indices,j,false);
                foreach(int index in indices)writer.Write(index);
                var range=new JArray(sub.indexCount,sub.baseVertex,(int)sub.topology,sub.indexStart);
                if(captureBounds){
                    range.Add(sub.firstVertex);range.Add(sub.vertexCount);
                    range.Add(V(sub.bounds.center));range.Add(V(sub.bounds.size));
                }
                parts.Add(range);
            }
            var bounds=mesh.bounds;
            payload=bytes.ToArray();
            return new JObject{{"name",mesh.name},{"n",n},{"format",(int)m.indexFormat},{"flags",flags},{"layout",layout},
                {"center",V(bounds.center)},{"size",V(bounds.size)},{"parts",parts}};
        }
    }
}
