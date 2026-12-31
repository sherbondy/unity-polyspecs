using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GamutTrial : MonoBehaviour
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

    static readonly TextureFormat[] storage = {
        TextureFormat.RGBAFloat, TextureFormat.RGBAHalf,
        TextureFormat.RGFloat, TextureFormat.RGHalf,
        TextureFormat.RFloat, TextureFormat.RHalf
    };
    static readonly GraphicsFormat[] formats = {
        GraphicsFormat.R32G32B32A32_SFloat, GraphicsFormat.R16G16B16A16_SFloat,
        GraphicsFormat.R32G32_SFloat, GraphicsFormat.R16G16_SFloat,
        GraphicsFormat.R32_SFloat, GraphicsFormat.R16_SFloat
    };

    static RenderTexture Target(int i, int side)
    {
        var desc = new RenderTextureDescriptor(side, side, formats[i], 0) {
            useMipMap = true, autoGenerateMips = false, mipCount = -1
        };
        var dst = new RenderTexture(desc) { filterMode = FilterMode.Bilinear };
        if (!dst.Create()) throw new InvalidOperationException("RenderTexture.Create");
        return dst;
    }

    void Record(RenderTexture t, int level)
    {
        int side = t.width >> level;
        int stride = (stage < 2 ? 4 : stage < 4 ? 2 : 1) * (stage % 2 == 0 ? 4 : 2);
        var r = AsyncGPUReadback.Request(t, level);
        r.WaitForCompletion();
        Check(!r.hasError && r.width == side && r.height == side, "HDR extent");
        var data = r.GetData<byte>();
        Check(data.Length == stride * side * side, "HDR byte count");
        Note(data.Length);
        for (int i = 0; i < data.Length; ++i) Note(data[i]);
    }

    void Update()
    {
        if (complete) return;
        const int size = 4;
        var active = RenderTexture.active;
        var source = new Texture2D(size, size, storage[stage], false, true);
        var cpu = new Texture2D(size, size, storage[stage], false, true);
        var first = Target(stage, size);
        var second = Target(stage, size / 2);
        try
        {
            for (int j = 0; j < size; j++)
            for (int i = 0; i < size; i++)
                source.SetPixel(i, j, new Color(-2.125f + i * 0.25f + j,
                    5.25f - j * 0.5f, i * 8 + j * 0.0625f, 1 + i * 0.5f));
            source.Apply(false);
            Graphics.CopyTexture(source, 0, 0, first, 0, 0);
            Record(first, 0);
            first.GenerateMips();
            Record(first, 1);
            Record(first, 2);
            Graphics.Blit(first, second);
            Record(second, 0);
            RenderTexture.active = first;
            cpu.ReadPixels(new Rect(0, 0, size, size), 0, 0, false);
            for (int i = 0; i < size; i++) Note(cpu.GetPixel(i, size - 1 - i));
            GL.Clear(false, true, new Color(-0.25f, 7.5f, 56.0625f, 1.125f));
            Record(first, 0);
            Graphics.CopyTexture(second, 0, 0, 0, 0, 2, 2, first, 0, 0, 1, 1);
            Record(first, 0);
            Check(first.graphicsFormat == formats[stage], "HDR format");
            End();
            complete = stage == sections.Length;
        }
        finally
        {
            RenderTexture.active = active;
            first.Release();
            second.Release();
            Destroy(first);
            Destroy(second);
            Destroy(cpu);
            Destroy(source);
        }
    }
}
