using System;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Rendering;
using System.Collections.Generic;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MarlTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[3600];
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

    struct Surface
    {
        public Vector3 point;
        public Color32 pigment;
        public Vector2 uv;
    }

    Surface Vertex(int index, int row)
    {
        return new Surface {
            point = new Vector3(index % 2, index / 2, row + .25f),
            pigment = new Color32((byte)(13 * index), (byte)(128 + row), 12, 255),
            uv = new Vector2(index % 2, index / 2 + row)
        };
    }

    void Record(Mesh m)
    {
        Note(m.vertexCount);
        Note(m.vertexAttributeCount);
        Note(m.vertexBufferCount);
        Note(m.GetVertexBufferStride(0));
        var input = new List<VertexAttributeDescriptor>();
        var subset = new VertexAttributeDescriptor[2];
        Note(m.GetVertexAttributes(input)); Note(m.GetVertexAttributes(subset));
        foreach (var d in input)
        {
            Note((int)d.attribute); Note((int)d.format); Note(d.dimension); Note(d.stream);
            Note(m.GetVertexAttributeOffset(d.attribute));
        }
        foreach (var d in subset) Note((int)d.attribute);
        Note((int)m.GetVertexAttribute(1).format);
        var points = new List<Vector3>();
        var colors = new List<Color32>();
        var values = new List<Color>();
        var uvs = new List<Vector2>();
        m.GetVertices(points); m.GetColors(colors); m.GetColors(values); m.GetUVs(0, uvs);
        for (int i = 0; i < points.Count; i++)
        {
            Note(points[i]); Note(colors[i].r); Note(colors[i].g);
            Note(values[i].b); Note(values[i].a); Note(uvs[i]);
        }
        var a = new List<ushort>();
        var b = new List<int>();
        Note(m.subMeshCount);
        for (int k = 0; k < m.subMeshCount; k++)
        {
            var d = m.GetSubMesh(k);
            Note(d.indexStart); Note(d.indexCount); Note(d.baseVertex);
            Note(d.firstVertex); Note(d.vertexCount); Note(d.bounds.center); Note(d.bounds.extents);
            Note((int)m.GetTopology(k)); Note(m.GetBaseVertex(k)); Note(m.GetIndexStart(k)); Note(m.GetIndexCount(k));
            m.GetIndices(a, k, false); m.GetIndices(b, k);
            Note(a.Count); Note(b.Count);
            foreach (var i in a) Note(i);
            foreach (var i in b) Note(i);
            m.GetTriangles(a, k, true); m.GetTriangles(b, k, false);
            foreach (var i in a) Note(i);
            foreach (var i in b) Note(i);
        }
        End();
    }

    void Start()
    {
        var m = new Mesh();
        var attributes = new[]{
            new VertexAttributeDescriptor(VertexAttribute.Position),
            new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2)
        };
        var src = new Surface[8];
        for (int i = 0; i < src.Length; i++) src[i] = Vertex(i % 4, i / 4);
        var order = new ushort[]{ 0, 2, 1, 2, 3, 1, 0, 2, 1, 2, 3, 1 };
        var ranges = new[]{ new SubMeshDescriptor(0, 6), new SubMeshDescriptor(6, 6) { baseVertex = 4 } };
        m.SetVertexBufferParams(8, attributes);
        m.SetVertexBufferData(src, 0, 0, src.Length);
        m.SetIndexBufferParams(order.Length, IndexFormat.UInt16);
        m.SetIndexBufferData(order, 0, 0, order.Length);
        m.SetSubMeshes(ranges);
        Check(m.GetVertexBufferStride(0) == 24 && m.GetIndices(1)[0] == 4, "packed stream");
        Record(m);
        var alt = new List<Surface>(src);
        alt[2] = Vertex(2, 3);
        m.SetVertexBufferData(alt, 2, 2, 1);
        m.SetIndexBufferData(new List<ushort>{3, 1, 2, 0, 3}, 1, 0, 3);
        m.SetSubMeshes(new List<SubMeshDescriptor>(ranges), 0, 2);
        Record(m);
        using var desc = new NativeArray<VertexAttributeDescriptor>(attributes, Allocator.Temp);
        using var data = new NativeArray<Surface>(src, Allocator.Temp);
        using var indices = new NativeArray<ushort>(order, Allocator.Temp);
        using var draws = new NativeArray<SubMeshDescriptor>(ranges, Allocator.Temp);
        m.SetVertexBufferParams(src.Length, desc);
        m.SetVertexBufferData(data, 0, 0, src.Length);
        m.SetIndexBufferData(indices, 0, 0, order.Length);
        m.SetSubMeshes(draws);
        Record(m);
        m.SetSubMeshes(draws, 1, 1); Record(m);
        m.SetSubMeshes(new List<SubMeshDescriptor>(ranges)); Record(m);
        m.SetSubMeshes(ranges, 0, 1); Record(m);
        m.SetIndexBufferParams(order.Length, IndexFormat.UInt16);
        m.SetIndexBufferData(indices, 0, 0, order.Length);
        m.subMeshCount = 2;
        m.SetSubMesh(0, ranges[0]);
        m.SetSubMesh(1, ranges[1]); Record(m);
        m.MarkModified();
        var holder = new GameObject("Palette");
        holder.SetActive(false);
        var filter = holder.AddComponent<MeshFilter>();
        var renderer = holder.AddComponent<MeshRenderer>();
        filter.sharedMesh = m;
        var overlay = new Mesh();
        overlay.SetVertices(m.vertices);
        overlay.SetColors(m.colors32);
        renderer.additionalVertexStreams = overlay;
        Note(renderer.additionalVertexStreams == overlay);
        Note(filter.sharedMesh == m);
        Check(filter.sharedMesh == m && renderer.additionalVertexStreams == overlay, "local stream");
        renderer.additionalVertexStreams = null;
        Note(renderer.additionalVertexStreams == null); End();

        using var lower = new NativeArray<ushort>(new ushort[]{0,2,1,2,3,1}, Allocator.Temp);
        m.SetIndices(lower, MeshTopology.Triangles, 0, true, 0);
        m.SetIndices(new List<ushort>{0,1,2,3}, 0, 3, MeshTopology.Triangles, 1, true, 4);
        Record(m);
        m.SetTriangles(new List<int>{0,2,1,2,3,1}, 0, 3, 0, true, 0);
        m.SetTriangles(new ushort[]{0,1,2}, 1, true, 4);
        Record(m);
        m.SetIndices(new ushort[]{0,1,2}, MeshTopology.Triangles, 0, true, 0);
        m.SetIndices(new List<int>{0,2,1,0,1,2}, MeshTopology.Triangles, 1, true, 4);
        Record(m);
        m.SetTriangles(new List<ushort>{0,1,2,2,3,1}, 0, true, 0);
        m.SetTriangles(new int[]{3,0,2,1}, 1, 3, 1, true, 4);
        Record(m);
        Destroy(holder); Destroy(overlay); Destroy(m);
        complete = true;
    }
}
