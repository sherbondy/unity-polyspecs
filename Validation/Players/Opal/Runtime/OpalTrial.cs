using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OpalTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[11];
    public float[] samples = new float[2400];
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


    public MeshFilter source;
    Mesh shape;
    int passes;
    readonly List<int> list = new List<int>();

    void Record(Mesh m, int i)
    {
        var descriptor = m.GetSubMesh(i);
        Note((int)m.GetTopology(i));
        Note((int)descriptor.topology);
        Note(descriptor.indexCount);
        Note(m.GetIndexStart(i));
        Note(m.GetIndexCount(i));
        Note(m.GetBaseVertex(i));
        Note(descriptor.baseVertex);
        var original = m.GetIndices(i, false);
        var applied = m.GetIndices(i);
        m.GetIndices(list, i, true);
        Note(original.Length);
        Note(applied.Length);
        Note(list.Count);
        Check(applied.Length == list.Count && original.Length == list.Count, "list length");
        for (int j = 0; j < applied.Length; j++)
        {
            Note(original[j]);
            Note(applied[j]);
            Note(list[j]);
            Check(original[j] + descriptor.baseVertex == applied[j] && applied[j] == list[j], "base vertex");
        }
        Check(descriptor.topology == m.GetTopology(i), "topology");
        End();
    }

    void Start()
    {
        var asset = source.sharedMesh;
        shape = source.mesh;
        Check(shape != null && shape != asset && shape == source.sharedMesh, "filter clone");
        Check(shape.subMeshCount == 5 && shape.vertexCount == 6, "source shape");
        for (int i = 0; i < shape.subMeshCount; i++) Record(shape, i);
    }

    void Update()
    {
        if (complete) return;
        // Hold each draw for two frames so both players submit it.
        if (passes++ % 2 != 0) return;
        switch (stage)
        {
            case 5: shape.SetIndices(new[] { 4, 1, 2, 3 }, MeshTopology.Points, 0); break;
            case 6: shape.SetIndices(new[] { 4, 1, 2, 3 }, MeshTopology.Lines, 0); break;
            case 7: shape.SetIndices(new[] { 4, 1, 2, 3 }, MeshTopology.LineStrip, 0); break;
            case 8: shape.SetIndices(new[] { 0, 1, 2, 3 }, MeshTopology.Quads, 0, true, 1); break;
            case 9: shape.SetTriangles(new[] { 4, 1, 2, 4, 2, 3 }, 0); break;
            case 10:
                shape.SetIndices(new[] { 0 }, MeshTopology.Points, 0, true, 5);
                break;
        }
        Record(shape, 0);
        if (stage == sections.Length) complete = true;
    }
}
