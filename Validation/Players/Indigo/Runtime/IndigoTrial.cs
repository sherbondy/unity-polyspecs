using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class IndigoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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
    void Note(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void End() => sections[stage++] = count;

    public Material effect;
    void Update()
    {
        if (complete) return;
        var last = RenderTexture.active;
        var source = new Texture2D(2, 2, TextureFormat.RGBA32, false, true);
        var target = new RenderTexture(4, 2, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        var readback = new Texture2D(4, 2, TextureFormat.RGBA32, false, true);
        var cmd = new CommandBuffer();
        var copy = new Material(effect);
        try
        {
            for (int row = 0; row < 2; row++)
            {
                source.SetPixel(0, row, Color.black);
                source.SetPixel(1, row, Color.white);
            }
            source.wrapMode = TextureWrapMode.Clamp;
            source.filterMode = stage % 2 == 0 ? FilterMode.Point : FilterMode.Bilinear;
            source.Apply(false);
            target.Create();
            var active = stage < 4 ? effect : copy;
            active.SetColor("_Tint", stage < 4 ? Color.cyan : Color.yellow);
            active.SetFloat("_Amount", stage < 2 ? 1f : stage < 4 ? 0.5f : 0.75f);
            if (stage < 2 || stage == 4) Graphics.Blit(source, target, active, 0);
            else
            {
                cmd.Blit(source, target, active, 0);
                Graphics.ExecuteCommandBuffer(cmd);
            }
            RenderTexture.active = target;
            readback.ReadPixels(new Rect(0, 0, 4, 2), 0, 0, false);
            for (int x = 0; x < 4; x++) Note(readback.GetPixel(x, 0));
            var mid = readback.GetPixel(1, 0);
            var bright = readback.GetPixel(3, 0);
            // Unity's named yellow is not pure RGB (1, 1, 0).
            var expected = stage < 4 ? Color.cyan : Color.Lerp(Color.white, Color.yellow, .75f);
            Check(Mathf.Abs(mid.g - (stage % 2 == 0 ? 0 : .25f * expected.g)) < .01f, "Source filter");
            Check(Mathf.Abs(bright.g - expected.g) < .01f && bright.a > .99f && readback.GetPixel(0, 0).g < .01f, "Source or alpha");
            Check(Mathf.Abs(bright.r - (stage < 2 ? 0f : stage < 4 ? .5f : 1f)) < .01f, "Animated strength");
            Check(Mathf.Abs(bright.b - expected.b) < .01f, "Tint or material instance");
            Check(stage < 4 || effect.GetColor("_Tint") == Color.cyan, "Changed shared material");
            End();
            complete = stage == sections.Length;
        }
        finally
        {
            RenderTexture.active = last;
            cmd.Release();
            target.Release();
            Destroy(copy);
            Destroy(target);
            Destroy(readback);
            Destroy(source);
        }
    }
}
