using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TwillTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[24];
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
    void Note(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void End() => sections[stage++] = count;


    static RenderTexture Target(int side, bool mips, bool high)
    {
        var desc = new RenderTextureDescriptor(side, side,
            high ? GraphicsFormat.R32G32B32A32_SFloat : GraphicsFormat.R16G16B16A16_SFloat, 0) {
            useMipMap = mips, autoGenerateMips = false, mipCount = mips ? -1 : 1
        };
        var rt = new RenderTexture(desc) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Repeat };
        if (!rt.Create()) throw new InvalidOperationException("RenderTexture.Create");
        return rt;
    }

    void Record(RenderTexture t)
    {
        var r = AsyncGPUReadback.Request(t, 0, TextureFormat.RGBAFloat);
        r.WaitForCompletion();
        Check(!r.hasError && r.width == t.width && r.height == t.height, "Float readback");
        var data = r.GetData<float>();
        Check(data.Length == 4 * t.width * t.height, "Float length");
        for (int i = 0; i < data.Length; ++i) Note(data[i]);
    }

    readonly float[] levels = { -0.5f, 0, 0.25f, 0.5f, 0.501f, 0.55f, 1, 1.5f, 1.75f, 2, 3.75f, 8 };

    void Update()
    {
        if (complete || Time.frameCount < 3) return;
        var active = RenderTexture.active;
        var src = Target(4, true, true);
        var dst = Target(4, false, false);
        var input = new Texture2D(4, 4, TextureFormat.RGBAFloat, true, true);
        var from = RTHandles.Alloc(src);
        var to = RTHandles.Alloc(dst);
        var cmd = new CommandBuffer();
        try
        {
            // Different content in every mip identifies the selected level
            // independently of the sampler's spatial reconstruction.
            for (int level = 0; level < 3; level++)
            {
                int side = 4 >> level;
                for (int i = 0; i < side * side; i++)
                {
                    float f = 1.0f + (i + 1) * (1.0f / 16384);
                    input.SetPixel(i % side, i / side, new Color(f, -f, level, 31.7f * (i + 1)), level);
                }
            }
            input.Apply(false);
            for (int level = 0; level < 3; level++) Graphics.CopyTexture(input, 0, level, src, 0, level);
            bool linear = stage % 2 == 1;
            float mip = levels[stage / 2];
            Note(mip); Note(linear);
            Blitter.BlitCameraTexture(cmd, from, to, mip, linear);
            Graphics.ExecuteCommandBuffer(cmd);
            Check(RenderTexture.active == active, "Restore after execution");
            Record(dst);
            Record(src);
            End();
            complete = stage == sections.Length;
        }
        finally
        {
            RenderTexture.active = active;
            cmd.Release();
            from.Release();
            to.Release();
            src.Release();
            dst.Release();
            Destroy(src);
            Destroy(dst);
            Destroy(input);
        }
    }
}
