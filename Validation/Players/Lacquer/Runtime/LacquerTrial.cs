using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LacquerTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[6000];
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

    static class Names
    {
        public static readonly string Sprite = "Sprites/Default";
        public static readonly string Missing = "Hidden/PolySpecsTests/NoSuchShader";
    }
    static readonly string Fill = Names.Sprite;
    static readonly string NotAvailable = Names.Missing;
    void NoteColor(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void NoteVector(Vector4 v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    int light, row, matrix, opacity, paintId, tint;
    void Start()
    {
        light = Shader.PropertyToID("_LacquerLight"); row = Shader.PropertyToID("_LacquerRow");
        matrix = Shader.PropertyToID("_LacquerTransform"); paintId = Shader.PropertyToID("_LacquerPaint");
        opacity = Shader.PropertyToID("_LacquerOpacity"); tint = Shader.PropertyToID("_LacquerTint");
        Check(Shader.Find(NotAvailable) == null, "Unknown shader");
        var fill = Shader.Find(Fill);
        Note(fill != null);
        Note(fill != null && fill.name == Fill);
        if (fill)
        {
            var material = new Material(fill);
            Note(material.shader == fill); Note(material.HasProperty("_MainTex")); Note(material.HasProperty("_Color"));
            Destroy(material);
        }
    }

    void Record()
    {
        Note(Shader.GetGlobalInteger("_LacquerPaint"));
        Note(Shader.GetGlobalFloat(opacity));
        NoteVector(Shader.GetGlobalVector("_LacquerLight"));
        NoteColor(Shader.GetGlobalColor(tint));
        var samples = new List<float> { -123f };
        Shader.GetGlobalFloatArray(row, samples);
        Note(samples.Count);
        foreach (var sample in samples) Note(sample);
        var transformValue = Shader.GetGlobalMatrix("_LacquerTransform");
        NoteVector(transformValue.GetColumn(3));
        Note(transformValue.MultiplyPoint3x4(Vector3.one));
    }

    void Update()
    {
        if (complete) return;
        float f = stage * .125f;
        var sun = new Vector4(f, 1 + f, .25f - f, .5f);
        var paint = new Color(.25f, f, .5f, 1);
        var values = new float[] { f, 1, 2, 3 };
        var first = Matrix4x4.Translate(new Vector3(f, 2, -3));
        var second = first * Matrix4x4.Scale(new Vector3(f, .5f, -1));
        Shader.SetGlobalInteger(paintId, 20000001 + stage);
        Shader.SetGlobalVector(light, sun);
        Shader.SetGlobalFloat("_LacquerOpacity", 1 - f);
        Shader.SetGlobalColor("_LacquerTint", paint);
        Shader.SetGlobalFloatArray("_LacquerRow", values);
        Shader.SetGlobalMatrix(matrix, first);
        values[0] = -f;
        if ((stage & 1) != 0) Shader.SetGlobalFloatArray(row, new List<float>{f, -2});
        Record();
        using (var buffer = new CommandBuffer { name = "Paint" })
        {
            buffer.SetGlobalFloat(opacity, .5f);
            buffer.SetGlobalMatrix(matrix, second);
            buffer.SetGlobalVector(light, -sun);
            buffer.SetGlobalColor(tint, Color.blue);
            buffer.SetGlobalFloatArray(row, values);
            values[0] = 123;
            Record();
            Graphics.ExecuteCommandBuffer(buffer);
            Record();
            buffer.Clear();
        }
        Check(Shader.GetGlobalInteger(paintId) == 20000001 + stage, "Integer precision");
        End();
        complete = stage == sections.Length;
    }
}
