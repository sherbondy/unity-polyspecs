using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SashTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[20];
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

    // Probe the same descriptor twice, change one setting, then restore it.
    // The blit and post-processing pools can reuse a previous color target.
    bool Resize(ref RTHandle handle, int phase)
    {
        bool change = phase == 2;
        bool scaled = stage >= 10 && stage <= 15;
        var d = new RenderTextureDescriptor(18, 12, GraphicsFormat.R8G8B8A8_UNorm, 0)
        {
            msaaSamples = 1, useMipMap = stage == 3 || stage == 4 || stage == 8,
            autoGenerateMips = false
        };
        var filter = FilterMode.Point;
        var wrap = TextureWrapMode.Clamp;
        var name = scaled && stage != 11 ? "" : ("Sash" + stage);
        float bias = 0;
        var factor = new Vector2(0.125f, 0.125f);
        int aniso = 1;
        switch (stage)
        {
            case 0: if (change) d.width += 4; break;
            case 1: if (change) d.height += 4; break;
            case 2: if (change) d.graphicsFormat = GraphicsFormat.R16G16B16A16_SFloat; break;
            case 3: d.useMipMap = !change; break;
            case 4: d.autoGenerateMips = change; break;
            case 5: if (change) filter = FilterMode.Bilinear; break;
            case 6: if (change) wrap = TextureWrapMode.Mirror; break;
            case 7: if (change) aniso = 3; break;
            case 8: bias = change ? -0.5f : 0.25f; break;
            case 9: if (change) name = ""; break;
            case 10: if (change) d.width += 9; break;
            case 11: if (change) name = "Other"; break;
            case 12: if (change) factor.x = 0.25f; break;
            case 13: if (change) scaled = false; break;
            case 14: if (change) factor.y = 0.25f; break;
            case 15: if (change) factor.x = 0.5f; break;
            case 16: if (change) d.width += 4; break;
            case 17: if (change) d.height += 4; break;
            case 18: if (change) wrap = TextureWrapMode.Repeat; break;
            case 19: if (change) filter = FilterMode.Trilinear; break;
        }
        if (stage == 18 || stage == 19)
        {
            var graph = new UnityEngine.Rendering.RenderGraphModule.TextureDesc(d)
            {
                filterMode = filter, wrapMode = wrap, anisoLevel = aniso
            };
            return RenderingUtils.ReAllocateHandleIfNeeded(ref handle, graph, name);
        }
        if (scaled)
            return RenderingUtils.ReAllocateHandleIfNeeded(ref handle, factor, d, filter, wrap, aniso, bias, name);
        return RenderingUtils.ReAllocateHandleIfNeeded(ref handle, d, filter, wrap, aniso, bias, name);
    }

    void Update()
    {
        if (complete || Time.frameCount < 3) return;
        if (stage >= 14)
        {
            int capacity = stage == 14 || stage == 16 ? 0 : stage == 17 ? 1 : 32;
            Check(RenderingUtils.SetMaxRTHandlePoolCapacity(capacity), "URP pool");
        }
        RTHandle handle = null, first = null;
        try
        {
            for (int phase = 0; phase < 4; phase++)
            {
                var old = handle;
                bool changed = Resize(ref handle, phase);
                var rt = handle.rt;
                if (phase == 0) first = handle;
                Check(rt && rt.IsCreated(), "missing allocation");
                Check(rt.width > 0 && rt.height > 0, "extent");
                Note(changed);
                Note(ReferenceEquals(old, handle));
                Note(ReferenceEquals(first, handle));
                Note(old != null && old.rt != null);
                Note(handle.name.Length);
                Note(handle.useScaling);
                Note(handle.scaleFactor.x);
                Note(handle.scaleFactor.y);
                Note(rt.width);
                Note(rt.height);
                Note((int)rt.graphicsFormat);
                Note(rt.useMipMap);
                Note(rt.autoGenerateMips);
                Note((int)rt.filterMode);
                Note((int)rt.wrapMode);
                Note(rt.anisoLevel);
                Note(rt.mipMapBias);
            }
            End();
            complete = stage == sections.Length;
        }
        finally
        {
            handle?.Release();
        }
    }
}
