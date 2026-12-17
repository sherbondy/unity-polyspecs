using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
using Object = UnityEngine.Object;

public sealed class CubeTrial : MonoBehaviour
{
    public ReflectionProbe west, east;
    public Cubemap source;
    public MeshRenderer shell;
    public int checks;
    public string summary;

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Cube check " + checks);
        checks++;
    }

    void Near(float a, float b) => Check(Mathf.Abs(a - b) < .0005f);

    void Compare(float x, ReflectionProbeUsage usage, ReflectionProbe first, float weight, int count)
    {
        shell.transform.position = Vector3.right * x;
        shell.reflectionProbeUsage = usage;
        var list = new List<ReflectionProbeBlendInfo>();
        list.Add(default);
        shell.GetClosestReflectionProbes(list);
        Check(list.Count == count);
        if (count == 0) return;
        Check(list[0].probe == first);
        Near(list[0].weight, weight);
        if (count > 1)
        {
            Check(list[1].probe != first);
            Near(list[1].weight, 1f - weight);
        }
    }

    public void Evaluate()
    {
        Check(source != null && west.customBakedTexture == source && east.texture == source);
        Check(source.dimension == TextureDimension.Cube && source.isReadable);
        Check(source.width == 8 && source.height == 8 && source.mipmapCount == 4);
        Check(source.format == TextureFormat.RGBA32 && source.wrapMode == TextureWrapMode.Clamp);
        Check(ReflectionProbe.minBakedCubemapResolution == 16 && ReflectionProbe.maxBakedCubemapResolution == 2048);
        Check(west.mode == ReflectionProbeMode.Custom && west.refreshMode == ReflectionProbeRefreshMode.OnAwake);
        var b = east.bounds;
        Near(b.center.x, 2); Near(b.size.x, 4);
        east.transform.localScale = new Vector3(2, 4, 1);
        east.transform.rotation = Quaternion.Euler(0, 90, 0);
        east.center = new Vector3(3, 1, 0);
        b = east.bounds;
        Near(b.center.x, 5); Near(b.center.y, 1); Near(b.extents.z, 2);
        east.center = Vector3.zero;
        ReflectionProbe.UpdateCachedState();
        Compare(-3, ReflectionProbeUsage.BlendProbes, null, 0, 0);
        Compare(-2, ReflectionProbeUsage.BlendProbesAndSkybox, west, .5f, 1);
        Compare(.25f, ReflectionProbeUsage.BlendProbes, west, 4f / 7, 2);
        Compare(2, ReflectionProbeUsage.BlendProbes, east, 2f / 3, 2);
        Compare(2, ReflectionProbeUsage.Simple, east, 1, 2);
        Compare(0, ReflectionProbeUsage.Off, null, 0, 0);
        east.importance = 5;
        ReflectionProbe.UpdateCachedState();
        Compare(0, ReflectionProbeUsage.BlendProbes, east, .5f, 2);
        east.enabled = false;
        ReflectionProbe.UpdateCachedState();
        Compare(1, ReflectionProbeUsage.BlendProbes, west, 1, 1);
        east.enabled = true;
        east.importance = 1;
        east.transform.position = Vector3.zero;
        east.size = Vector3.one * 2;
        ReflectionProbe.UpdateCachedState();
        Compare(.75f, ReflectionProbeUsage.BlendProbes, west, .25f, 2);

        var c = new Cubemap(8, TextureFormat.RGBA32, true);
        Check(c.isReadable && !c.isDataSRGB && c.graphicsFormat == GraphicsFormat.R8G8B8A8_UNorm);
        Check(c.filterMode == FilterMode.Bilinear && c.wrapMode == TextureWrapMode.Clamp);
        for (int i = 0; i < 6; i++)
        {
            var side = (CubemapFace)i;
            var pixels = source.GetPixels(side);
            Check(pixels.Length == 64);
            Near(pixels[24].r, (i * 35 + 3) / 255f);
            Near(source.GetPixel(side, 0, 0, 3).g, 111 / 255f);
            c.SetPixels(pixels, side);
            c.SetPixel(side, 1, 3, Color.magenta);
            Near(c.GetPixel(side, 1, 3).b, 1);
            var row = c.GetPixelData<Color32>(0, side);
            Check(row.Length == 64 && row[25].r == 255);
            row[25] = new Color32(173, 17, 63, 45);
            Near(c.GetPixel(side, 1, 3).r, 173 / 255f);
        }
        c.Apply();
        for (int i = 0; i < 6; i++)
        {
            var side = (CubemapFace)i;
            var pixels = c.GetPixelData<Color32>(1, side);
            Check(pixels.Length == 16);
            Check(pixels[2].r == i * 35 + 3);
            var src = new Color32[6];
            src[2] = new Color32(21, 97, 152, 199);
            c.SetPixelData(src, 2, side, 2);
            Near(c.GetPixel(side, 0, 0, 2).g, 97 / 255f);
        }
        c.CopyPixels(source, 4, 2, CubemapFace.PositiveY, 2);
        Near(c.GetPixel(CubemapFace.PositiveY, 0, 0, 2).g, 74 / 255f);
        var clone = new Cubemap(8, GraphicsFormat.R8G8B8A8_UNorm, TextureCreationFlags.MipChain, 4);
        clone.CopyPixels(source);
        Near(clone.GetPixel(CubemapFace.NegativeZ, 3, 1).r, 178 / 255f);
        c.Apply(false, true);
        Check(!c.isReadable);
        east.bakedTexture = clone;
        east.mode = ReflectionProbeMode.Baked;
        Check(east.texture == clone);
        east.mode = ReflectionProbeMode.Custom;
        Check(east.texture == source);
        var d = new RenderTextureDescriptor(16, 16, RenderTextureFormat.ARGB32, 16);
        d.dimension = TextureDimension.Cube;
        var outTex = new RenderTexture(d);
        Check(outTex.Create() && outTex.IsCreated());
        Check(outTex.dimension == TextureDimension.Cube && outTex.volumeDepth == 1);
        outTex.Release();
        Check(!outTex.IsCreated());
        var item = new GameObject("New probe").AddComponent<ReflectionProbe>();
        item.resolution = 64;
        item.timeSlicingMode = ReflectionProbeTimeSlicingMode.IndividualFaces;
        item.boxProjection = true;
        Check(item.enabled && item.resolution == 64 && item.boxProjection);
        item.Reset();
        Check(item.resolution == 128 && item.timeSlicingMode == ReflectionProbeTimeSlicingMode.AllFacesAtOnce);
        item.enabled = false;
        summary = "Cubemap PASS";
    }

    void Start() => Evaluate();
}
