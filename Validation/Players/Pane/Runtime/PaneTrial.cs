using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PaneTrial : MonoBehaviour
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

    void Update()
    {
        if (complete || Time.frameCount < 3) return;
        var active = RenderTexture.active;
        var src = Target(4, true, true);
        var dst = Target(8, false, (stage & 1) == 0);
        var input = new Texture2D(4, 4, TextureFormat.RGBAFloat, false, true);
        var from = RTHandles.Alloc(src);
        var to = RTHandles.Alloc(dst);
        var cmd = new CommandBuffer();
        try
        {
            for (int j = 0; j < 4; j++)
            for (int i = 0; i < 4; i++)
                input.SetPixel(i, j, new Color(-2 + i * 0.5f + j,
                    5.25f - j * 0.5f, i * 8 + j * 0.0625f, 1 + i * 0.5f));
            input.Apply(false);
            Graphics.CopyTexture(input, 0, 0, src, 0, 0);
            src.GenerateMips();
            Check(from.rt == src && to.rt == dst, "Handle alias");
            RenderTexture.active = dst;
            GL.Clear(false, true, new Color(9, -7, 0.5f, 1));
            RenderTexture.active = active;
            var flip = new Vector4(-1, -1, 1, 1);
            var area = new Rect(2, 1, 4, 6);
            bool linear = (stage & 1) != 0;
            switch (stage / 2)
            {
                case 0:
                    Blitter.BlitCameraTexture(cmd, from, to, 0, linear);
                    break;
                case 1:
                    Blitter.BlitCameraTexture(cmd, from, to, flip, 0, linear);
                    break;
                case 2:
                    Blitter.BlitCameraTexture(cmd, from, to, area, 0, linear);
                    break;
                case 3:
                    cmd.SetRenderTarget(dst);
                    cmd.SetViewport(area);
                    cmd.EnableScissorRect(new Rect(3, 2, 3, 4));
                    Blitter.BlitTexture(cmd, from, flip, 0, linear);
                    cmd.DisableScissorRect();
                    break;
                case 4:
                    Blitter.BlitCameraTexture(cmd, from, to, new Vector4(2, 0.5f, -0.5f, 0.25f), 1, linear);
                    break;
                case 6:
                    Blitter.BlitCameraTexture(cmd, from, to, 1, linear);
                    break;
                case 7:
                    Blitter.BlitCameraTexture(cmd, from, to, 2, linear);
                    break;
                case 8:
                    src.filterMode = FilterMode.Trilinear;
                    Blitter.BlitCameraTexture(cmd, from, to, 1, linear);
                    break;
                case 9:
                    cmd.SetRenderTarget(dst);
                    cmd.SetViewport(new Rect(1, 2, 6, 4));
                    Blitter.BlitTexture(cmd, from, new Vector4(1, 1, 0, 0), 0, linear);
                    break;
                case 10:
                    Blitter.BlitCameraTexture(cmd, from, to, 0.75f, linear);
                    break;
                case 11:
                    Blitter.BlitCameraTexture(cmd, from, to, 1.25f, linear);
                    break;
                default:
                    Blitter.BlitCameraTexture(cmd, from, to, area, 1, linear);
                    Blitter.BlitTexture(cmd, from, new Vector4(0.5f, -1, 0.5f, 1), 0, linear);
                    break;
            }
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
