using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GouacheTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[16384];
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

    void Read(Gradient g,float t)
    {
        Color c = g.Evaluate(t);
        Color32 ink = c;
        Note(t); Note(c.r); Note(c.g); Note(c.b); Note(c.a);
        Note(ink.r); Note(ink.g); Note(ink.b); Note(ink.a);
    }
    void Inspect(Gradient g)
    {
        Note((int)g.mode);
        Note((int)g.colorSpace);
        Note(g.colorKeys.Length);
        foreach (var k in g.colorKeys) { Note(k.time); Note(k.color.r); Note(k.color.g); Note(k.color.b); }
        foreach (float t in new[] { -.01f,0,.1f,.125f,.25f,.333333f,.666666f,.75f,.99f,1f,1.01f }) Read(g,t);
        for (int i = 0; i <= 144; ++i) Read(g, (float)i / 144);
        Check(g.alphaKeys.Length == 2, "Two alpha keys");
        End();
    }
    void Start()
    {
        var g = new Gradient();
        var alpha = new[] { new GradientAlphaKey(.125f, .1f), new GradientAlphaKey(.8125f, .8f) };
        g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.yellow, 1) }, alpha);
        Inspect(g);
        g.SetKeys(new[] {new GradientColorKey(new Color(.1f, 0, 1), .125f),
            new GradientColorKey(new Color(.4f, .9f, .2f), .3125f),
            new GradientColorKey(new Color(1, .2f, .05f), .75f),
            new GradientColorKey(new Color(.2f, .7f, .4f), 1)},alpha);
        Inspect(g);
        g.mode = GradientMode.Fixed; Inspect(g);
        g.mode = GradientMode.PerceptualBlend; Inspect(g);
        g.colorSpace = ColorSpace.Linear; Inspect(g);
        g.colorSpace = ColorSpace.Gamma; Inspect(g);
        g.mode = GradientMode.Blend; Inspect(g);
        g.colorSpace = ColorSpace.Linear; Inspect(g);
        complete = true;
    }
}
