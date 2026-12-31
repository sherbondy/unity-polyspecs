using System;
using System.Collections.Generic;
using UnityEngine;
using RootMotion;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PeridotTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[8192];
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


    public Material surface;
    void Record(Matrix4x4 m)
    {
        for (int i = 0; i < 16; ++i) Note(m[i]);
        Note(m.MultiplyPoint3x4(new Vector3(.25f, .5f, -.125f)));
        Note(m.MultiplyVector(Vector3.up));
    }

    void Inspect(Material m, int view, int path)
    {
        Note(m.HasMatrix(view)); Note(m.HasMatrix(path));
        // A copy may have dropped runtime-only shader properties.
        if (m.HasMatrix(view)) Record(m.GetMatrix("_RigToPanel"));
        var values = m.GetMatrixArray(path);
        Note(values == null ? -1 : values.Length);
        if (values == null || values.Length == 0) return;
        foreach (var v in values) Record(v);
        values[0] = Matrix4x4.zero;
        var copy = new List<Matrix4x4> { Matrix4x4.identity };
        m.GetMatrixArray("_Chain", copy);
        Note(copy.Count);
        Check(copy.Count == values.Length, "matrix list length");
        Record(copy[0]);
    }

    void Start()
    {
        int view = Shader.PropertyToID("_RigToPanel"), path = Shader.PropertyToID("_Chain");
        var panel = new Material(surface);
        var block = new MaterialPropertyBlock();
        var target = gameObject.AddComponent<MeshRenderer>();
        target.sharedMaterial = panel;
        for (int i = 0; i < sections.Length; i++)
        {
            var basis = Quaternion.Euler(i - 5, i * 12, 2 - i);
            var pose = basis * Quaternion.Euler(-58 + i * 12, i * 4, i - 3);
            var axis = pose * Vector3.forward;
            float pitch = QuaTools.GetPitch(basis, axis);
            Note(pitch);
            Note(V3Tools.GetPitch(basis * Vector3.forward, basis * Vector3.up, axis));
            double elevation = -Math.Asin((Quaternion.Inverse(basis) * axis).y) * 180 / Math.PI;
            Note((float)elevation);
            Check(Math.Abs(elevation - pitch) < .005, "local pitch");
            var wrist = Matrix4x4.TRS(new Vector3(i * .01f, .5f, i * -.125f), pose, Vector3.one);
            var tip = wrist * Matrix4x4.Translate(new Vector3(.04f, 0, .18f));
            var relative = Matrix4x4.Rotate(Quaternion.Inverse(basis)) * wrist;
            panel.SetMatrix(view, relative);
            var chain = new List<Matrix4x4> { wrist, tip };
            if (i % 3 != 1) chain.Add(relative);
            panel.SetMatrixArray(path, chain);
            chain.Clear();
            Inspect(panel, view, path);
            Check(panel.HasMatrix(view) && panel.GetMatrixArray(path).Length >= 2, "dynamic matrix property");
            var other = new Material(panel);
            panel.SetMatrix("_RigToPanel", tip);
            Inspect(other, view, path);
            other.CopyPropertiesFromMaterial(panel);
            Inspect(other, view, path);
            block.Clear();
            block.SetMatrix(view, wrist);
            block.SetMatrixArray(path, new[] { tip, wrist, relative });
            target.SetPropertyBlock(block);
            block.Clear();
            target.GetPropertyBlock(block);
            Record(block.GetMatrix(view));
            var read = new List<Matrix4x4>();
            block.GetMatrixArray(path, read);
            Note(read.Count);
            foreach (var v in read) Record(v);
            Check(read.Count == 3, "property block chain");
            Destroy(other);
            End();
        }
        Destroy(panel);
        complete = true;
    }
}
