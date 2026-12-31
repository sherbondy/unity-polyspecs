using System;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class JerseyTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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


    void Values(float f, Vector4 v, Matrix4x4 m, float[] floats, Vector4[] vectors, Matrix4x4[] matrices)
    {
        Note(f); Note(v.x); Note(v.w); Note(m.m00); Note(m.m03); Note(m.m11);
        Note(floats == null ? -1 : floats.Length);
        if (floats != null && floats.Length != 0)
        {
            Note(floats[0]); Note(floats[floats.Length - 1]);
            floats[0] = 0;
        }
        else { Note(0); Note(0); }
        Note(vectors == null ? -1 : vectors.Length);
        if (vectors != null && vectors.Length != 0)
        {
            Note(vectors[0].x); Note(vectors[vectors.Length - 1].y);
            vectors[0] = Vector4.zero;
        }
        else { Note(0); Note(0); }
        Note(matrices == null ? -1 : matrices.Length);
        if (matrices != null && matrices.Length != 0)
        {
            Note(matrices[0].m03); Note(matrices[matrices.Length - 1].m03);
            matrices[0] = Matrix4x4.zero;
        }
        else { Note(0); Note(0); }
    }

    void Observe(int key, int kind)
    {
        Values(kind == 0 ? Shader.GetGlobalFloat(key) : 0,
            kind == 1 ? Shader.GetGlobalVector(key) : Vector4.zero,
            kind == 2 ? Shader.GetGlobalMatrix(key) : Matrix4x4.zero,
            Shader.GetGlobalFloatArray(key), Shader.GetGlobalVectorArray(key), Shader.GetGlobalMatrixArray(key));
        // A returned array is a snapshot. Mutating it must leave the next
        // scalar read and the values in the caller's list unchanged.
        var floats = new System.Collections.Generic.List<float> { 51 };
        Shader.GetGlobalFloatArray(key, floats);
        Note(floats.Count);
        Note(floats.Count != 0 ? floats[0] : 0);
    }

    void Start()
    {
        for (int i = 0; i < sections.Length; ++i)
        {
            int key = Shader.PropertyToID("_Jersey" + i);
            int kind = i % 3;
            var f = new[] { 1f + i, 3f + i, -4f - i };
            var v = new[] { new Vector4(i + 1, 4, -2, .5f), new Vector4(2, 8, 1, i) };
            var m = new[] { Matrix4x4.Translate(new Vector3(3 + i, 4, 5)), Matrix4x4.Translate(new Vector3(-3 - i, 2, 1)) };
            for (int round = 0; round < 2; round++)
            {
                bool single = round == 0 ? i < 6 : (i / 3) % 2 == 0;
                if (kind == 0)
                {
                    if (single) Shader.SetGlobalFloat(key, -12);
                    else Shader.SetGlobalFloatArray(key, f);
                    f[0] += 10;
                }
                else if (kind == 1)
                {
                    if (single) Shader.SetGlobalColor(key, Color.white);
                    else Shader.SetGlobalVectorArray(key, v);
                    v[0] = Vector4.zero;
                }
                else
                {
                    if (single) Shader.SetGlobalMatrix(key, Matrix4x4.Scale(new Vector3(2, 4, 8)));
                    else Shader.SetGlobalMatrixArray(key, m);
                    m[0] = Matrix4x4.identity;
                }
                Observe(key, kind);
                Observe(key, kind);
                Check(Shader.PropertyToID("_Jersey" + i) == key, "Uniform token");
            }
            End();
        }
        complete = true;
    }
}
