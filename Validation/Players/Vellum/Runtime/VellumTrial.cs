using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class VellumTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[13000];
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

    public ParticleSystem source;
    void Channels(Color32 c)
    {
        Note(c.r); Note(c.g); Note(c.b); Note(c.a);
    }
    void Sweep(Color32 tint, Gradient g, int denominator)
    {
        var curve = source.colorOverLifetime;
        curve.enabled = true;
        curve.color = new ParticleSystem.MinMaxGradient(g);
        var p = new ParticleSystem.Particle {
            startColor = tint, startSize = 1, startLifetime = 1, randomSeed = 201
        };
        for (int i = 0; i <= denominator; i++)
        {
            float t = (float)i / denominator;
            p.remainingLifetime = 1 - t;
            Channels(g.Evaluate(t));
            Channels(p.GetCurrentColor(source));
        }
    }

    void Start()
    {
        source.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        var g = new Gradient();
        g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.yellow, 1) },
                  new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
        var ink = new Color32(24, 127, 210, 255);
        var glass = new Color32(193, 109, 57, 123);
        Sweep(Color.white, g, 256);
        End();
        Sweep(ink, g, 128);
        Sweep(ink, g, 99);
        End();
        Sweep(glass, g, 128);
        End();
        Sweep(new Color32(0, 2, 1, 0), g, 64);
        End();
        g.SetKeys(new[] {
            new GradientColorKey(new Color(.1f, 0, 1), .125f),
            new GradientColorKey(new Color(.4f, .9f, .2f), .3125f),
            new GradientColorKey(new Color(1, .2f, .05f), .75f),
            new GradientColorKey(new Color(.2f, .7f, .4f), 1) },
            new[] { new GradientAlphaKey(.125f, 0), new GradientAlphaKey(.95f, .33f), new GradientAlphaKey(.625f, 1) });
        Sweep(Color.white, g, 128);
        Sweep(glass, g, 96);
        End();
        var over = source.colorOverLifetime;
        over.color = new Color(.3125f, .375f, .9f, .5f);
        for (int i = 0; i <= 255; ++i)
        {
            byte value = (byte)i;
            var p = new ParticleSystem.Particle {
                startLifetime = 1, remainingLifetime = .5f, startSize = 1,
                startColor = new Color32(value,value,value,value), randomSeed = (uint)(i + 1)
            };
            Channels(p.GetCurrentColor(source));
        }
        Check(source.particleCount == 0, "Inspection is read only");
        End();
        g.mode = GradientMode.Fixed;
        Sweep(Color.white, g, 64); Sweep(glass, g, 64);
        End();
        g.mode = GradientMode.PerceptualBlend;
        Sweep(Color.white, g, 64); Sweep(glass, g, 64);
        End();
        complete = true;
    }
}
