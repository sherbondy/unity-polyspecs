using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Unity.Collections;
using Unity.Jobs;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public sealed class StreamDataTrial : MonoBehaviour
{
    [StructLayout(LayoutKind.Sequential)]
    struct Vertex
    {
        public Vector3 p;
        public Color32 color;
        public Vector2 uv;
    }

    struct Fill : IJob
    {
        public Mesh.MeshData data;
        public void Execute()
        {
            var vertices = data.GetVertexData<Vertex>();
            var indices = data.GetIndexData<ushort>();
            var normals = data.GetVertexData<Vector3>(1);
            for (int i = 0; i < 4; i++)
            {
                vertices[i] = new Vertex
                {
                    p = new Vector3(i & 1, i >> 1, 0),
                    color = new Color32((byte)(i * 20), 82, 255, 255),
                    uv = new Vector2(i, 1f / (1 + i))
                };
                normals[i] = Vector3.back;
            }
            indices[0] = 0; indices[1] = 2; indices[2] = 1;
            indices[3] = 1; indices[4] = 2; indices[5] = 3;
        }
    }

    public int checks;
    public string summary;
    void Check(bool condition)
    {
        if (!condition) throw new InvalidOperationException("Stream data check " + checks);
        checks++;
    }

    public void Evaluate()
    {
        var batch = Mesh.AllocateWritableMeshData(2);
        Check(batch.Length == 2 && batch[0].subMeshCount == 0);
        var layout = new NativeArray<VertexAttributeDescriptor>(4, Allocator.Temp);
        layout[0] = new VertexAttributeDescriptor(VertexAttribute.Position);
        layout[1] = new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4);
        layout[2] = new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2);
        layout[3] = new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 3, 1);
        for (int slot = 0; slot < batch.Length; slot++)
        {
            var m = batch[slot];
            m.SetVertexBufferParams(4, layout);
            m.SetIndexBufferParams(6, IndexFormat.UInt16);
            var vertices = m.GetVertexData<Vertex>();
            var colors = m.GetVertexData<byte>();
            new Fill { data = m }.Schedule().Complete();
            Check(colors.Length == 96 && colors[36] == 20 && colors[37] == 82);
            Check(m.GetVertexBufferStride(0) == 24 && m.GetVertexBufferStride(1) == 12);
            Check(m.vertexBufferCount == 2 && m.vertexCount == 4);
            Check(m.HasVertexAttribute(VertexAttribute.Color) && !m.HasVertexAttribute(VertexAttribute.Normal));
            Check(m.GetVertexAttributeStream(VertexAttribute.TexCoord1) == 1);
            Check(m.GetVertexAttributeDimension(VertexAttribute.TexCoord1) == 3);
            Check(m.GetVertexAttributeOffset(VertexAttribute.TexCoord0) == 16);
            Check(m.GetVertexAttributeFormat(VertexAttribute.Color) == VertexAttributeFormat.UNorm8);
            colors[12] = (byte)(100 + slot);
            Check(vertices[0].color.r == 100 + slot);
            m.subMeshCount = 1;
            m.SetSubMesh(0, new SubMeshDescriptor(0, 6));
            var part = m.GetSubMesh(0);
            Check(part.firstVertex == 0 && part.vertexCount == 4 && part.indexCount == 6);
            Check(part.bounds.center == new Vector3(.5f, .5f, 0));
            m.lodCount = 2;
            m.SetLod(0, 0, new MeshLodRange(0, 6));
            m.SetLod(0, 1, new MeshLodRange(3, 3));
            m.lodSelectionCurve = new Mesh.LodSelectionCurve(1, -1);
            Check(m.lodSelectionCurve.IsValid() && m.lodSelectionCurve.lodBias == -1);
            Check(m.GetLod(0, 1).indexStart == 3);
        }
        layout.Dispose();
        var first = new Mesh { name = "Target" };
        var other = new Mesh();
        var meshes = new List<Mesh> { first, other };
        Mesh.ApplyAndDisposeWritableMeshData(batch, meshes);
        Check(first.name == "Target" && first.vertexCount == 4 && first.colors32[0].r == 100);
        Check(other.colors32[0].r == 101 && first.uv2[3] == Vector2.zero);
        Check(first.GetIndexCount(0) == 6 && first.GetIndexCount(0, 1) == 3);
        Check(first.GetIndexStart(0, 1) == 3 && first.GetIndices(0, 1, true)[0] == 1);
        Check(first.lodCount == 2 && first.lodSelectionCurve.lodSlope == 1);
        var snapshot = Mesh.AcquireReadOnlyMeshData(new[] {first, other});
        var before = snapshot[0];
        Check(before.vertexCount == 4 && before.subMeshCount == 1 && before.indexFormat == IndexFormat.UInt16);
        var copy = Mesh.AllocateWritableMeshData(first);
        var edit = copy[0];
        var rgba = edit.GetVertexData<byte>();
        rgba[12] = 42;
        Mesh.ApplyAndDisposeWritableMeshData(copy, first);
        Check(first.colors32[0].r == 42 && before.GetVertexData<Vertex>()[0].color.r == 100);
        var read = new NativeArray<Vector3>(5, Allocator.Temp);
        read[4] = Vector3.one;
        before.GetVertices(read);
        Check(read[3] == new Vector3(1,1,0) && read[4] == Vector3.one);
        before.GetUVs(1,read);
        Check(read[3] == Vector3.back);
        read.Dispose();
        var paint = new NativeArray<Color32>(4, Allocator.Temp);
        before.GetColors(paint);
        Check(paint[2].r == 40 && paint[1].g == 82);
        paint.Dispose();
        var tri = new NativeArray<int>(3, Allocator.Temp);
        before.GetIndices(tri, 0, 1, true);
        Check(tri[0] == 1 && tri[1] == 2 && tri[2] == 3);
        tri.Dispose();
        snapshot.Dispose();
        var one = Mesh.AcquireReadOnlyMeshData(first);
        Check(one[0].GetVertexData<Vertex>()[0].color.r == 42);
        one.Dispose();
        var spare = Mesh.AllocateWritableMeshData(meshes);
        Check(spare.Length == 2 && spare[1].GetIndexData<ushort>()[5] == 3);
        spare.Dispose();
        first.SetTriangles(new[] {2,1,0}, 0, 1, true, 0);
        Check(first.GetIndices(0, 1, true)[0] == 2 && first.GetIndices(0).Length == 6);
        first.RecalculateBounds();
        Check(first.bounds.center == new Vector3(.5f, .5f, 0));
        var ranges = new List<MeshLodRange>();
        first.GetLods(ranges, 0);
        Check(ranges.Count == 2 && ranges[1].indexCount == 3);
        summary = "StreamData PASS";
    }
    void Start() => Evaluate();
}
