using System;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Rendering;
using System.Collections.Generic;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GneissTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[3700];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    struct Basis
    {
        public Vector3 vertex, normal;
        public Vector4 tangent;
    }
    struct Paint
    {
        public Color32 tint;
        public Vector3 mapping;
    }

    void Build(Mesh.MeshData data, int tile)
    {
        var attrs = new[]{
            new VertexAttributeDescriptor(VertexAttribute.Position),
            new VertexAttributeDescriptor(VertexAttribute.Normal),
            new VertexAttributeDescriptor(VertexAttribute.Tangent, VertexAttributeFormat.Float32, 4),
            new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4, 1),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 3, 1)
        };
        if (tile == 0) data.SetVertexBufferParams(4, attrs);
        else
        {
            using var desc = new NativeArray<VertexAttributeDescriptor>(attrs, Allocator.Temp);
            data.SetVertexBufferParams(4, desc);
        }
        data.SetIndexBufferParams(9, tile == 0 ? IndexFormat.UInt16 : IndexFormat.UInt32);
        var basis = data.GetVertexData<Basis>(0);
        var pigment = data.GetVertexData<Paint>(1);
        Check(basis.Length == 4 && pigment.Length == 4, "interleaved streams");
        for (int i = 0; i < 4; i++)
        {
            var p = new Vector3(i % 2, i / 2, tile + .125f * i);
            basis[i] = new Basis { vertex = p, normal = Vector3.back, tangent = new Vector4(1, 0, 0, -1) };
            pigment[i] = new Paint { tint = new Color32((byte)(13 * i), 47, (byte)(13 * tile), 255), mapping = p };
        }
        var indices = new[]{ 0, 2, 1, 2, 3, 1, 0, 2, 3 };
        if (tile == 0)
        {
            var dst = data.GetIndexData<ushort>();
            for (int i = 0; i < indices.Length; i++) dst[i] = (ushort)indices[i];
        }
        else data.GetIndexData<int>().CopyFrom(indices);
        data.subMeshCount = 1;
        data.SetSubMesh(0, new SubMeshDescriptor(0, 9));
        data.lodCount = 2;
        data.SetLod(0, 0, new MeshLodRange { indexStart = 0, indexCount = 6 });
        data.SetLod(0, 1, new MeshLodRange { indexStart = 6, indexCount = 3 });
        data.lodSelectionCurve = new Mesh.LodSelectionCurve { lodSlope = 1.5f, lodBias = tile + 2 };
    }

    void Read(Mesh.MeshData data)
    {
        Note(data.vertexCount); Note(data.vertexBufferCount); Note((int)data.indexFormat);
        for (int s = 0; s < data.vertexBufferCount; s++) Note(data.GetVertexBufferStride(s));
        for (int i = 0; i < 6; i++)
        {
            var attr = (VertexAttribute)i;
            bool present = data.HasVertexAttribute(attr);
            Note(present);
            if (!present) continue;
            Note(data.GetVertexAttributeDimension(attr));
            Note(data.GetVertexAttributeStream(attr));
            Note((int)data.GetVertexAttributeFormat(attr));
            Note(data.GetVertexAttributeOffset(attr));
        }
        var section = data.GetSubMesh(0);
        Note(data.subMeshCount);
        Note(section.indexStart); Note(section.indexCount); Note(section.baseVertex);
        Note(section.firstVertex); Note(section.vertexCount);
        Note(section.bounds.center); Note(section.bounds.extents);
        Note(data.lodCount);
        Note(data.lodSelectionCurve.lodSlope);
        Note(data.lodSelectionCurve.lodBias);
        for (int l = 0; l < data.lodCount; l++)
        {
            var range = data.GetLod(0, l);
            Note(range.indexStart); Note(range.indexCount);
        }
        using var v = new NativeArray<Vector3>(4, Allocator.Temp);
        using var q = new NativeArray<Vector4>(4, Allocator.Temp);
        using var uv = new NativeArray<Vector2>(4, Allocator.Temp);
        using var rgba = new NativeArray<Color32>(4, Allocator.Temp);
        using var linear = new NativeArray<Color>(4, Allocator.Temp);
        data.GetVertices(v);
        for (int i = 0; i < 4; i++) Note(v[i]);
        data.GetNormals(v);
        for (int i = 0; i < 4; i++) Note(v[i]);
        data.GetTangents(q);
        for (int i = 0; i < 4; i++) { Note(q[i].x); Note(q[i].y); Note(q[i].z); Note(q[i].w); }
        data.GetColors(rgba); data.GetColors(linear);
        for (int i = 0; i < 4; i++)
        {
            Note(rgba[i].r); Note(rgba[i].g); Note(rgba[i].b); Note(rgba[i].a);
            Note(linear[i].r); Note(linear[i].g); Note(linear[i].b); Note(linear[i].a);
        }
        data.GetUVs(0, uv); data.GetUVs(0, v); data.GetUVs(0, q);
        for (int i = 0; i < 4; i++)
        {
            Note(uv[i]); Note(v[i]);
            Note(q[i].x); Note(q[i].y); Note(q[i].z); Note(q[i].w);
        }
        using var full = new NativeArray<int>(9, Allocator.Temp);
        using var small = new NativeArray<ushort>(9, Allocator.Temp);
        data.GetIndices(full, 0, true); data.GetIndices(small, 0, false);
        for (int i = 0; i < 9; i++) { Note(full[i]); Note(small[i]); }
        data.GetIndices(full, 0, 1, true); data.GetIndices(small, 0, 1, false);
        for (int i = 0; i < 3; i++) { Note(full[i]); Note(small[i]); }
        End();
    }

    void Start()
    {
        var a = new Mesh(); var b = new Mesh();
        var output = new[]{a,b};
        var tiles = new List<Mesh> { b, a };
        var writable = Mesh.AllocateWritableMeshData(2);
        Note(writable.Length);
        Build(writable[0], 0);
        Build(writable[1], 1);
        Read(writable[0]);
        Read(writable[1]);
        Mesh.ApplyAndDisposeWritableMeshData(writable, output);
        var snapshot = Mesh.AcquireReadOnlyMeshData(tiles);
        Note(snapshot.Length);
        Read(snapshot[0]);
        Read(snapshot[1]);
        var deformation = Mesh.AllocateWritableMeshData(tiles);
        var vertex = deformation[1].GetVertexData<Basis>();
        var basis = vertex[2];
        basis.vertex.z = -4;
        vertex[2] = basis;
        Mesh.ApplyAndDisposeWritableMeshData(deformation, tiles);
        Read(snapshot[1]);
        Note(snapshot[1].GetVertexData<Basis>()[2].vertex);
        Check(snapshot[1].GetVertexData<Basis>()[2].vertex.z == .25f, "snapshot ownership");
        snapshot.Dispose();
        using (var read = Mesh.AcquireReadOnlyMeshData(output))
        {
            Note(read.Length);
            Read(read[0]);
            Read(read[1]);
        }
        Check(a.vertices[2].z == -4, "writable copy");
        var target = new Mesh();
        var single = Mesh.AllocateWritableMeshData(a);
        Note(single.Length);
        Mesh.ApplyAndDisposeWritableMeshData(single, target);
        using (var check = Mesh.AcquireReadOnlyMeshData(target)) Read(check[0]);
        var pair = Mesh.AllocateWritableMeshData(output);
        Read(pair[0]);
        Read(pair[1]);
        pair.Dispose();
        Destroy(a); Destroy(b); Destroy(target);
        complete = true;
    }
}
