using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LatitudesTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[23000];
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

    static RenderTexture Target(int w, int h, bool cube, bool wide)
    {
        var format = wide ? GraphicsFormat.R32G32B32A32_SFloat : GraphicsFormat.R8G8B8A8_UNorm;
        var desc = new RenderTextureDescriptor(w, h, format, 0) {
            dimension = cube ? TextureDimension.Cube : TextureDimension.Tex2D,
            useMipMap = cube, autoGenerateMips = false, mipCount = cube ? -1 : 1
        };
        var dst = new RenderTexture(desc) { filterMode = FilterMode.Trilinear, anisoLevel = 0 };
        if (!dst.Create()) throw new InvalidOperationException("RenderTexture.Create");
        return dst;
    }
    void Paint(RenderTexture cube, bool wide)
    {
        for (int i = 0; i < cube.mipmapCount; i++)
        {
            int side = cube.width >> i;
            var t = new Texture2D(side, side, wide ? TextureFormat.RGBAFloat : TextureFormat.RGBA32, false, true);
            Color c = wide ? new Color(i, 1f - i / 8f, 1f / (1 << i), 1f) :
                (Color)new Color32((byte)(i * 60), (byte)(255 - i * 60), (byte)(i * 37 + 21), (byte)(i * 73 + 17));
            for (int j = 0; j < side; j++)
            for (int k = 0; k < side; k++) t.SetPixel(k, j, c);
            t.Apply(false);
            for (int f = 0; f < 6; f++) Graphics.CopyTexture(t, 0, 0, cube, f, i);
            Destroy(t);
        }
    }

    void Record(RenderTexture t, int level, bool wide)
    {
        var r = AsyncGPUReadback.Request(t, level);
        r.WaitForCompletion();
        int n = (t.width >> level) * (t.height >> level) * 4 * (t.dimension == TextureDimension.Cube ? 6 : 1);
        Check(!r.hasError, "Readback");
        Check(r.layerCount * r.layerDataSize == n * (wide ? 4 : 1), "Subresource length");
        for (int f = 0; f < r.layerCount; f++)
        {
            if (wide)
            {
                var values = r.GetData<float>(f);
                for (int i = 0; i < values.Length; i++) Note(values[i]);
            }
            else
            {
                var bytes = r.GetData<byte>(f);
                for (int i = 0; i < bytes.Length; i++) Note(bytes[i]);
            }
        }
    }

    void Update()
    {
        if (complete) return;
        var prior = QualitySettings.anisotropicFiltering;
        var active = RenderTexture.active;
        bool hdr = stage >= 4, wide = hdr || stage % 2 == 0;
        int n = stage / 2;
        int width = n == 0 ? 17 : n == 1 ? 25 : n == 2 ? 19 : stage == 6 ? 8 : 20;
        int height = n == 0 ? 9 : n == 1 ? 24 : n == 2 ? 9 : stage == 6 ? 4 : 10;
        int edge = n % 2 == 0 ? 16 : 64;
        var src = Target(edge, edge, true, hdr);
        var dst = Target(width, height, false, wide);
        try
        {
            QualitySettings.anisotropicFiltering = AnisotropicFiltering.Disable;
            Paint(src, hdr);
            Record(src, src.mipmapCount - 2, hdr);
            if (stage == 4) Record(src, 0, true);
            if (stage == 5) src.filterMode = FilterMode.Bilinear;
            src.ConvertToEquirect(dst, Camera.MonoOrStereoscopicEye.Mono);
            Record(dst, 0, wide);
            End();
            complete = stage == sections.Length;
        }
        finally
        {
            RenderTexture.active = active;
            QualitySettings.anisotropicFiltering = prior;
            src.Release();
            dst.Release();
            Destroy(src);
            Destroy(dst);
        }
    }
}
