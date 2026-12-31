using System;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Rendering;
using System.Collections.Generic;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SchistTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[1600];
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

    struct Pair { public float column, row; }
    struct Site { public Pair grid; public float height; }
    struct Cell { public Site site; public float coverage; }
    struct Index { public short number; }
    struct Extra { public Cell cell; public float weight; }

    void Record(Mesh m)
    {
        Note(m.vertexCount);
        Note(m.vertexAttributeCount);
        Note(m.GetVertexBufferStride(0));
        foreach (var d in m.GetVertexAttributes())
        {
            Note((int)d.attribute);
            Note((int)d.format);
            Note(d.dimension);
            Note(d.stream);
            Note(m.GetVertexAttributeOffset(d.attribute));
        }
        End();
    }

    void UV(Mesh m, int channel)
    {
        var list = new List<Vector4>();
        m.GetUVs(channel, list);
        Note(list.Count);
        foreach (var v in list) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
        Note(m.GetVertexAttributeDimension(VertexAttribute.TexCoord0 + channel));
        Record(m);
    }

    void Start()
    {
        var m = new Mesh();
        using var sitesStore = new NativeArray<Site>(6, Allocator.Temp);
        var sites = sitesStore;
        using var cellsStore = new NativeArray<Cell>(6, Allocator.Temp);
        var cells = cellsStore;
        using var tintsStore = new NativeArray<uint>(6, Allocator.Temp);
        var tints = tintsStore;
        using var valuesStore = new NativeArray<float>(6, Allocator.Temp);
        var values = valuesStore;
        using var pairsStore = new NativeArray<Pair>(6, Allocator.Temp);
        var pairs = pairsStore;
        using var pathStore = new NativeArray<Index>(6, Allocator.Temp);
        var path = pathStore;
        for (int i = 0; i < 6; i++)
        {
            var pair = new Pair { column = i % 2, row = i / 2 };
            var site = new Site { grid = pair, height = .125f * i };
            sites[i] = site;
            cells[i] = new Cell { site = site, coverage = i * .25f - .5f };
            pairs[i] = pair;
            tints[i] = 0xFF020080u + (uint)(i * 258);
            values[i] = i * .25f - .625f;
            path[i] = new Index { number = (short)(i == 1 ? 2 : i == 2 ? 0 : 1) };
        }

        m.SetVertices(sites, 1, 4, MeshUpdateFlags.Default);
        var positions = m.vertices;
        Note(positions.Length);
        foreach (var p in positions) Note(p);
        Check(positions.Length == 4 && positions[3].z == .5f, "record slice");
        Record(m);
        m.SetNormals(sites, 0, 4);
        m.SetTangents(cells, 2, 4);
        sites[1] = default;
        Note(m.vertices[0]); Note(m.normals[1]);
        foreach (var n in m.normals) Note(n);
        foreach (var t in m.tangents) { Note(t.x); Note(t.y); Note(t.z); Note(t.w); }
        Check(m.vertices[0].x == 1 && m.normals[1].x == 1, "mesh owns a snapshot");
        Record(m);
        m.SetColors(tints, 1, 4);
        foreach (var c in m.colors32) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        Check(m.colors32[0].r == 130 && m.colors32[0].a == 255, "packed color");
        Record(m);
        m.SetColors(cells, 0, 4);
        foreach (var c in m.colors) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        Record(m);
        m.SetUVs(0, values, 1, 4); UV(m, 0);
        m.SetUVs(4, pairs, 0, 4); UV(m, 4);
        m.SetUVs(5, sites, 1, 4); UV(m, 5);
        m.SetUVs(7, cells, 2, 4); UV(m, 7);

        m.SetIndices(path, 1, 3, MeshTopology.Triangles, 0, true, 1);
        Note(m.GetIndexStart(0)); Note(m.GetIndexCount(0)); Note(m.GetBaseVertex(0));
        foreach (int i in m.GetIndices(0, false)) Note(i);
        foreach (int i in m.GetIndices(0)) Note(i);
        Note(m.bounds.min); Note(m.bounds.max);
        Check(m.GetIndices(0)[0] == 3 && m.GetIndices(0, false)[2] == 1, "base vertex");
        End();
        using var wrong = new NativeArray<byte>(1, Allocator.Temp);
        using var over = new NativeArray<Extra>(1, Allocator.Temp);
        int invalid = 0;
        try { m.SetVertices(cells); } catch (ArgumentException) { invalid++; }
        try { m.SetNormals(wrong); } catch (ArgumentException) { invalid++; }
        try { m.SetTangents(sites); } catch (ArgumentException) { invalid++; }
        try { m.SetColors(pairs); } catch (ArgumentException) { invalid++; }
        try { m.SetIndices(wrong, MeshTopology.Points, 0); } catch (ArgumentException) { invalid++; }
        try { m.SetUVs(0, path); } catch (ArgumentException) { invalid++; }
        try { m.SetUVs(1, over); } catch (ArgumentException) { invalid++; }
        Note(invalid); Check(invalid == 7, "unmanaged record size"); End();
        int outside = 0;
        try { m.SetUVs(9, values); } catch (ArgumentOutOfRangeException) { outside++; }
        try { m.SetUVs(1, values, 5, 2); } catch (ArgumentOutOfRangeException) { outside++; }
        try { m.SetIndices(path, -1, 3, MeshTopology.Triangles, 0); } catch (ArgumentOutOfRangeException) { outside++; }
        Note(outside); Check(outside == 3, "ranges"); End();
        m.SetUVs(4, values, values.Length, 0);
        Note(m.HasVertexAttribute(VertexAttribute.TexCoord4));
        Record(m);
        Destroy(m);
        complete = true;
    }
}
