using System;
using UnityEngine;
using UnityEngine.Rendering;
using Q = UnityEngine.QualitySettings;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TrellisTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
    public float[] samples = new float[4096];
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

    void ReadSprite(Sprite sprite)
    {
        Note(sprite.rect);
        Note(sprite.pivot);
        Note(UnityEngine.Sprites.DataUtility.GetMinSize(sprite));
        foreach (var uv in new[]{UnityEngine.Sprites.DataUtility.GetOuterUV(sprite),
            UnityEngine.Sprites.DataUtility.GetInnerUV(sprite), UnityEngine.Sprites.DataUtility.GetPadding(sprite)})
        {
            Note(uv.x); Note(uv.y); Note(uv.z); Note(uv.w);
        }
    }
    void InspectSprites()
    {
        var tex = new Texture2D(89, 61, TextureFormat.RGBA32, false);
        var region = new Rect(11, 12, 59, 39);
        var pivot = new Vector2(.125f, .875f);
        var plain = Sprite.Create(tex, region, pivot, 77f, 0, SpriteMeshType.FullRect);
        var sliced = Sprite.Create(tex, region, pivot, 82f, 0, SpriteMeshType.FullRect, new Vector4(2, 4, 6, 8));
        ReadSprite(plain); ReadSprite(sliced);
        var copy = Instantiate(sliced);
        ReadSprite(copy);
        var minSize = UnityEngine.Sprites.DataUtility.GetMinSize(copy);
        Check(minSize == new Vector2(8,12), "Border pairs");
        Destroy(plain); Destroy(sliced); Destroy(copy); Destroy(tex);
    }

    void SampleGlobals()
    {
        Note(Q.GetQualityLevel());
        Note(Q.globalTextureMipmapLimit); Note(Texture.globalMipmapLimit);
        Note((int)Q.anisotropicFiltering); Note((int)Texture.anisotropicFiltering);
    }

    void Sampling()
    {
        int quality = Q.GetQualityLevel();
        var aniso = Q.anisotropicFiltering;
        int mip = Q.globalTextureMipmapLimit;
        SampleGlobals();
        Q.anisotropicFiltering = AnisotropicFiltering.Disable;
        Q.globalTextureMipmapLimit = 1;
        SampleGlobals();
        Texture.anisotropicFiltering = AnisotropicFiltering.ForceEnable;
        Texture.globalMipmapLimit = 2;
        SampleGlobals();
        Q.SetQualityLevel(quality, false);
        SampleGlobals();
        Q.anisotropicFiltering = AnisotropicFiltering.Disable;
        Q.globalTextureMipmapLimit = 1;
        SampleGlobals();
        Texture.anisotropicFiltering = AnisotropicFiltering.Enable;
        Texture.globalMipmapLimit = 2;
        SampleGlobals();
        Q.SetQualityLevel(quality, true);
        SampleGlobals();
        if (Q.count > 1)
        {
            Q.SetQualityLevel((quality+1) % Q.count, false);
            SampleGlobals();
            Q.SetQualityLevel(quality, false);
            SampleGlobals();
        }
        Q.globalTextureMipmapLimit = mip;
        Q.anisotropicFiltering = aniso;
        SampleGlobals();
        Check(Q.anisotropicFiltering == aniso && Q.globalTextureMipmapLimit == mip, "Sampler restoration");
    }

    void Inspect(Texture2D t)
    {
        Note(t.width); Note(t.height); Note(t.mipmapCount);
        Note(t.ignoreMipmapLimit); Note(t.activeMipmapLimit); Note(t.isReadable);
        Note(t.mipmapLimitGroup == ""); Note(t.mipmapLimitGroup == "Canopy");
    }

    void InspectArray(Texture2DArray t)
    {
        Note(t.width); Note(t.height); Note(t.depth); Note(t.mipmapCount);
        Note(t.ignoreMipmapLimit); Note(t.activeMipmapLimit); Note(t.isReadable);
        Note(t.mipmapLimitGroup == ""); Note(t.mipmapLimitGroup == "Sky");
    }

    // Keep platform-dependent active limits separate from the
    // unscaled CPU texture dimensions and quality settings.
    void Upload(int width, int height, int levels)
    {
        const TextureFormat format = TextureFormat.RGBA32;
        var policy = new MipmapLimitDescriptor(true, "");
        var image = new Texture2D(width, height, format, levels, false, false, policy);
        var frames = new Texture2DArray(width, height, 2, format, levels, false, false, policy);
        Note(image.width); Note(image.height); Note(image.mipmapCount);
        Note(frames.mipmapCount); Note(image.ignoreMipmapLimit); Note(frames.ignoreMipmapLimit);
        image.Apply(false); frames.Apply(false);
        for (int bias = 0; bias <= 6; bias++)
        {
            Q.globalTextureMipmapLimit = bias;
            Note(Q.globalTextureMipmapLimit);
            Note(image.activeMipmapLimit); Note(frames.activeMipmapLimit);
            Note(Texture.globalMipmapLimit);
        }
        Q.globalTextureMipmapLimit = 3;
        image.Apply(true, true); frames.Apply(true, true);
        Note(image.isReadable); Note(frames.isReadable);
        Note(image.activeMipmapLimit); Note(frames.activeMipmapLimit);
        Q.globalTextureMipmapLimit = 1;
        Note(image.activeMipmapLimit); Note(frames.activeMipmapLimit);
        Q.globalTextureMipmapLimit = 0;
        Note(image.activeMipmapLimit); Note(frames.activeMipmapLimit);
        Check(image.width == width && frames.height == height, "CPU dimensions changed");
        Destroy(image); Destroy(frames);
    }

    void TextureSizes()
    {
        int initial = Q.globalTextureMipmapLimit;
        Q.globalTextureMipmapLimit = 0;
        for (int size = 2; size <= 256; size *= 2) Upload(size, size, -1);
        Upload(64, 32, -1); Upload(32, 64, -1); Upload(128, 8, -1);
        Upload(140, 70, -1); Upload(47, 21, -1); Upload(12, 125, -1);
        for (int levels = 1; levels <= 7; levels++) Upload(64, 64, levels);
        Q.globalTextureMipmapLimit = initial;
    }

    // Encode the source mip in red and magnify the image. Reading the
    // policy alone cannot distinguish the configured and resident levels.
    void SamplePolicy(Texture2D src, RenderTexture target, Texture2D pixel)
    {
        Note(Q.globalTextureMipmapLimit); Note(Texture.globalMipmapLimit);
        Note(src.activeMipmapLimit); Note(src.isReadable);
        RenderTexture old = RenderTexture.active;
        Graphics.Blit(src, target);
        RenderTexture.active = target;
        pixel.ReadPixels(new Rect(0, 0, 1, 1), 0, 0, false);
        RenderTexture.active = old;
        Color32 color = pixel.GetPixel(0, 0);
        Note(color.r); Note(color.g); Note(color.b); Note(color.a);
    }

    void TextureUpload()
    {
        int initial = Q.globalTextureMipmapLimit;
        Q.globalTextureMipmapLimit = 0;
        var src = new Texture2D(64, 64, TextureFormat.RGBA32, -1, true, false,
            new MipmapLimitDescriptor(true, ""));
        src.filterMode = FilterMode.Point;
        var target = new RenderTexture(64, 64, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        var pixel = new Texture2D(1, 1, TextureFormat.RGBA32, false, true);
        for (int level = 0; level < src.mipmapCount; level++)
        {
            int side = 64 >> level;
            var data = new Color32[side * side];
            for (int i = 0; i < data.Length; i++)
                data[i] = new Color32((byte)(30 * level + 9), 107, 128, 255);
            src.SetPixels32(data, level);
        }
        src.Apply(false);
        SamplePolicy(src, target, pixel);
        Texture.globalMipmapLimit = 2;
        SamplePolicy(src, target, pixel);
        Q.globalTextureMipmapLimit = 1;
        SamplePolicy(src, target, pixel);
        Q.globalTextureMipmapLimit = 3;
        SamplePolicy(src, target, pixel);
        src.Apply(false, true);
        SamplePolicy(src, target, pixel);
        Q.globalTextureMipmapLimit = 0;
        SamplePolicy(src, target, pixel);
        Q.globalTextureMipmapLimit = 1;
        SamplePolicy(src, target, pixel);
        target.Release();
        Destroy(target);
        Destroy(pixel);
        Destroy(src);
        Q.globalTextureMipmapLimit = initial;
    }

    void TexturePolicy()
    {
        const TextureFormat format = TextureFormat.RGBA32;
        var normal = new Texture2D(64, 32, format, true);
        var grouped = new Texture2D(64, 64, format, -1, false, false, new MipmapLimitDescriptor(true, "Canopy"));
        var global = new Texture2D(128, 128, format, -1, false, false, new MipmapLimitDescriptor(true, ""));
        var layers = new Texture2DArray(64, 64, 3, format, -1, false, false, new MipmapLimitDescriptor(true, "Sky"));
        var flat = new Texture2D(32, 32, format, false);
        normal.Apply();
        grouped.Apply();
        global.Apply();
        layers.Apply();
        flat.Apply();
        Inspect(normal); Inspect(grouped); Inspect(global); Inspect(flat); InspectArray(layers);
        Check(normal.ignoreMipmapLimit, "Constructor default");
        Note(Texture.globalMipmapLimit);
        Note((int)Texture.anisotropicFiltering);
        Texture.globalMipmapLimit = 3;
        Note(Q.globalTextureMipmapLimit);
        Q.globalTextureMipmapLimit = 3;
        Inspect(normal); Inspect(grouped); Inspect(global); InspectArray(layers);
        normal.ignoreMipmapLimit = false;
        grouped.ignoreMipmapLimit = true;
        layers.ignoreMipmapLimit = true;
        Inspect(normal); Inspect(grouped); InspectArray(layers);
        normal.Apply(true, true);
        Q.globalTextureMipmapLimit = 0;
        Inspect(normal); Inspect(grouped); Inspect(global); InspectArray(layers);
        Q.globalTextureMipmapLimit = 1;
        Destroy(normal);
        Destroy(grouped);
        Destroy(global);
        Destroy(layers);
        Destroy(flat);
    }

    int step, visits, events, from = -1, to = -1, renamed, previous, first;
    void Changed(int oldLevel, int newLevel)
    {
        from = oldLevel;
        to = newLevel;
        events++;
    }
    void Renamed(string oldName, string newName) => renamed++;

    void Profile()
    {
        Note(Q.GetQualityLevel());
        Note(Q.pixelLightCount);
        Note(Q.shadowCascades);
        Note(Q.globalTextureMipmapLimit);
        Note(Q.maximumLODLevel);
        Note(Q.particleRaycastBudget);
        Note(Q.vSyncCount);
        Note(Q.realtimeGICPUUsage);
        Note(Q.antiAliasing);
        Note(Q.asyncUploadTimeSlice);
        Note(Q.asyncUploadBufferSize);
        Note(Q.streamingMipmapsRenderersPerFrame);
        Note(Q.streamingMipmapsMaxLevelReduction);
        Note(Q.streamingMipmapsMaxFileIORequests);
        Note(Q.shadowDistance);
        Note(Q.shadowNearPlaneOffset);
        Note(Q.shadowCascade2Split);
        Note(Q.lodBias);
        Note(Q.meshLodThreshold);
        Note(Q.resolutionScalingFixedDPIFactor);
        Note(Q.terrainPixelError);
        Note(Q.terrainDetailDensityScale);
        Note(Q.terrainBasemapDistance);
        Note(Q.terrainDetailDistance);
        Note(Q.terrainTreeDistance);
        Note(Q.terrainBillboardStart);
        Note(Q.terrainFadeLength);
        Note(Q.terrainMaxTrees);
        Note(Q.streamingMipmapsMemoryBudget);
        Note((int)Q.shadows);
        Note((int)Q.shadowProjection);
        Note((int)Q.shadowResolution);
        Note((int)Q.shadowmaskMode);
        Note((int)Q.anisotropicFiltering);
        Note((int)Q.terrainQualityOverrides);
        Note((int)Q.skinWeights);
        Note(Q.enableLODCrossFade);
        Note(Q.softParticles);
        Note(Q.softVegetation);
        Note(Q.asyncUploadPersistentBuffer);
        Note(Q.realtimeReflectionProbes);
        Note(Q.billboardsFaceCameraPosition);
        Note(Q.useLegacyDetailDistribution);
        Note(Q.streamingMipmapsActive);
        Note(Q.streamingMipmapsAddAllCameras);
        Note(Q.shadowCascade4Split);
        Note(Q.renderPipeline != null);
        Note(Q.GetRenderPipelineAssetAt(Q.GetQualityLevel()) == Q.renderPipeline);
        Note((int)Q.activeColorSpace); Note((int)Q.desiredColorSpace);
    }

    void Visit(int index, string title)
    {
        Check(Q.GetQualityLevel() == index, "Wrong quality visitor");
        Check(title == Q.names[index], "Wrong profile name");
        Note(title.Length);
        Profile();
        visits++;
    }

    void Groups()
    {
        var list = TextureMipmapLimitGroups.GetGroups();
        Note(list.Length);
        foreach (var group in list)
        {
            Note(TextureMipmapLimitGroups.HasGroup(group));
            Note(group.Length);
            var bias = Q.GetTextureMipmapLimitSettings(group);
            Note((int)bias.limitBiasMode);
            Note(bias.limitBias);
        }
    }

    void Update()
    {
        if (complete) return;
        switch (step++)
        {
            case 0:
                previous = Q.GetQualityLevel();
                first = previous == 0 ? Q.count - 1 : 0;
                Q.activeQualityLevelChanged += Changed;
                Q.activeQualityLevelRenamed += Renamed;
                Note(Q.count); Note(Q.names.Length);
                var names = Q.names;
                names[0] = "Changed locally";
                Check(Q.names[0] != names[0], "Quality names must be a copy");
                var settings = Q.GetQualitySettings();
                Note(settings != null); Note(settings == Q.GetQualitySettings());
                Note(Q.maxQueuedFrames); Note(Q.disableSwapChainPreTransform);
                Profile();
                break;
            case 1:
                Q.ForEach(Visit);
                Check(visits == Q.count && previous == Q.GetQualityLevel(), "Visitor did not restore quality");
                Note(visits);
                break;
            case 2:
                bool caught = false;
                try
                {
                    Q.ForEach(() =>
                    {
                        Note(Q.GetQualityLevel());
                        if (Q.GetQualityLevel() == 1) throw new InvalidOperationException("Stop");
                    });
                }
                catch (InvalidOperationException) { caught = true; }
                Check(caught && previous == Q.GetQualityLevel(), "Exceptional restore");
                Note(caught);
                break;
            case 3:
                Q.SetQualityLevel(first, false);
                Check(Q.GetQualityLevel() == first, "Level change");
                Profile(); Groups();
                break;
            case 4:
                Q.SetLODSettings(1.75f, 2, false);
                Note(Q.lodBias); Note(Q.maximumLODLevel);
                Q.lodBias = 1.125f;
                Q.maximumLODLevel = 1;
                Q.meshLodThreshold = 3.25f;
                Q.enableLODCrossFade = !Q.enableLODCrossFade;
                Q.pixelLightCount = 3;
                Q.particleRaycastBudget = 18;
                Q.skinWeights = SkinWeights.TwoBones;
                Q.useLegacyDetailDistribution = !Q.useLegacyDetailDistribution;
                Profile();
                break;
            case 5:
                Q.shadows = ShadowQuality.All;
                Q.shadowmaskMode = ShadowmaskMode.DistanceShadowmask;
                Q.shadowResolution = ShadowResolution.High;
                Q.shadowProjection = ShadowProjection.StableFit;
                Q.shadowCascades = 4;
                Q.shadowCascade2Split = .6f;
                Q.shadowCascade4Split = new Vector3(.1f, .43f, .8f);
                Q.shadowDistance = 36;
                Q.shadowNearPlaneOffset = 1.7f;
                Q.asyncUploadBufferSize = 12;
                Q.asyncUploadTimeSlice = 6;
                Q.asyncUploadPersistentBuffer = !Q.asyncUploadPersistentBuffer;
                Q.realtimeGICPUUsage = 41;
                Q.resolutionScalingFixedDPIFactor = .75f;
                Profile();
                break;
            case 6:
                Q.terrainQualityOverrides = TerrainQualityOverrides.TreeDistance | TerrainQualityOverrides.DetailDensity;
                Q.terrainBasemapDistance = 670;
                Q.terrainBillboardStart = 47;
                Q.terrainPixelError = 5.25f;
                Q.terrainDetailDensityScale = .41f;
                Q.terrainDetailDistance = 83;
                Q.terrainMaxTrees = 23;
                Q.terrainTreeDistance = 241;
                Q.terrainFadeLength = 17;
                Profile();
                break;
            case 7:
                Q.streamingMipmapsAddAllCameras = !Q.streamingMipmapsAddAllCameras;
                Q.streamingMipmapsMaxFileIORequests = 137;
                Q.streamingMipmapsMaxLevelReduction = 5;
                Q.streamingMipmapsRenderersPerFrame = 81;
                Q.streamingMipmapsMemoryBudget = 128;
                Q.globalTextureMipmapLimit = 1;
                Q.SetTextureMipmapLimitSettings("Canopy", new TextureMipmapLimitSettings {
                    limitBias = 2, limitBiasMode = TextureMipmapLimitBiasMode.OverrideGlobalLimit });
                Q.SetTextureMipmapLimitSettings("Sky", new TextureMipmapLimitSettings {
                    limitBias = -1, limitBiasMode = TextureMipmapLimitBiasMode.OffsetGlobalLimit });
                var copy = Q.GetTextureMipmapLimitSettings("Canopy");
                copy.limitBias = 8;
                var groups = TextureMipmapLimitGroups.GetGroups();
                groups[0] = "Other";
                Check(!TextureMipmapLimitGroups.HasGroup("Other"), "Groups alias");
                Note(TextureMipmapLimitGroups.HasGroup("sky"));
                Profile(); Groups();
                break;
            case 8:
                TexturePolicy();
                break;
            case 9:
                TextureSizes();
                break;
            case 10:
                TextureUpload();
                break;
            case 11:
                Sampling();
                break;
            case 12:
                if (first == 0) Q.IncreaseLevel(false);
                else Q.DecreaseLevel(false);
                Profile(); Groups();
                break;
            case 13:
                Q.SetQualityLevel(first, false);
                Profile(); Groups();
                Q.SetQualityLevel(previous, false);
                Q.activeQualityLevelChanged -= Changed;
                Q.activeQualityLevelRenamed -= Renamed;
                Check(Q.GetQualityLevel() == previous, "Quality restoration");
                break;
            case 14:
                InspectSprites();
                complete = true;
                break;
        }
        Note(Q.GetQualityLevel()); Note(events); Note(from); Note(to); Note(renamed);
        End();
    }
}
