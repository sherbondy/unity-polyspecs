using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AtriumTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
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

    public Volume sky;
    VolumeStack layers;
    AtriumDaylight authored, live, blend;
    void InspectVolume()
    {
        var manager=VolumeManager.instance;
        if(stage==12)
        {
            Check(sky.sharedProfile.TryGet(out authored),"Serialized volume");
            layers=manager.CreateStack();
            blend=layers.GetComponent<AtriumDaylight>();
            Check(blend!=null,"Global profile contains custom type");
        }
        if(stage==13)
        {
            var profile=sky.profile;
            Check(profile.TryGet(out live)&&live!=authored,"Runtime profile");
            Note(live.strength.curvature);
            Note(live.strength.value);
            Note(profile.HasSubclassOf(typeof(VolumeComponent)));
            Note(profile.HasSubclassOf(typeof(AtriumDaylight)));
            live.strength.Override(1.75f);
            live.Detail.contrast.value=3;
            live.tint.overrideState=false;
            sky.weight=.75f;
        }
        if(stage==14)
        {
            sky.weight=1;
            live.Detail.lights.overrideState=false;
            live.tint.Override(new Color(.625f,.375f,.125f,1));
            live.strength.overrideState=false;
        }
        if(stage==15)
        {
            sky.weight=.25f;
            live.SetAllOverridesTo(false);
            live.Detail.contrast.Override(.5f);
            live.Detail.lights.Override(true);
        }
        if(stage==16)
        {
            sky.profile=null;
            sky.weight=.875f;
            var extra=ScriptableObject.CreateInstance<VolumeProfile>();
            var effect=extra.Add<AtriumDaylight>(false);
            effect.strength.Override(1);
            var target=ScriptableObject.CreateInstance<AtriumDaylight>();
            effect.Override(target,.5f);
            Note(target.strength.value);
            Note(target.parameters.Count);
            Note(effect.AnyPropertiesIsOverridden());
            Note(effect.edits);
            Destroy(effect); Destroy(target); Destroy(extra);
        }
        if(stage==17) sky.weight=0;
        if(blend==null||authored==null){failure="Missing volume input";complete=true;return;}
        var current=sky.HasInstantiatedProfile()?live:authored;
        int previous=current.edits;
        manager.Update(layers,transform,1<<21);
        Note(current.edits-previous);
        Note(authored.strength.value); Note(authored.Detail.contrast.value);
        Note(sky.HasInstantiatedProfile()); Note(current.Detail.lights.value);
        Note(blend.parameters.Count); Note(blend.strength.value);
        Note(blend.strength.overrideState); Note(blend.strength.curvature);
        Note(blend.tint.value.r); Note(blend.tint.value.g); Note(blend.tint.value.b);
        Note(blend.Detail.contrast.value); Note(blend.Detail.contrast.overrideState);
        Note(blend.Detail.lights.value); Note(blend.Detail.lights.overrideState);
        if(stage==17)manager.DestroyStack(layers);
    }

    public UniversalAdditionalCameraData view;
    public Light[] lamps;
    public Material surface;

    void ReadSurface()
    {
        void ColorSample(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        ColorSample(surface.color);
        ColorSample(surface.GetColor("_BaseColor"));
        ColorSample(surface.GetColor("_Color"));
        Note(surface.GetFloat("_Smoothness"));
        Note(surface.GetTextureOffset("_MainTex")); Note(surface.GetTextureOffset("_BaseMap"));
        Note(surface.GetTextureScale("_MainTex")); Note(surface.GetTextureScale("_BaseMap"));
        Note(surface.mainTextureOffset); Note(surface.mainTextureScale);
    }
    int tick;

    void RenderFrame()
    {
        var lens = view.GetComponent<Camera>();
        var prior = lens.targetTexture;
        var frame = new RenderTexture(160,120,24);
        lens.targetTexture = frame;
        lens.Render();
        lens.targetTexture = prior;
        frame.Release();
        Destroy(frame);
    }

    void GraphicsProfile(UniversalRenderPipelineAsset pipeline)
    {
        Note(GraphicsSettings.isScriptableRenderPipelineEnabled);
        Note(GraphicsSettings.currentRenderPipelineAssetType==pipeline.GetType());
        var settings=GraphicsSettings.GetGraphicsSettings();
        Note(settings!=null);
        Note(ReferenceEquals(settings,GraphicsSettings.GetGraphicsSettings()));
        var all=GraphicsSettings.allConfiguredRenderPipelines;
        Note(all.Length);
        int matches=0;
        for(int i=0;i<all.Length;i++)if(ReferenceEquals(all[i],pipeline))matches++;
        Note(matches);
        if(all.Length!=0)all[0]=null;
        var copy=GraphicsSettings.allConfiguredRenderPipelines;
        Note(!ReferenceEquals(all,copy));
        Note(copy.Length!=0&&copy[0]==pipeline);
        Note(GraphicsSettings.lightsUseLinearIntensity);
        Note(GraphicsSettings.lightsUseColorTemperature);
        Note(GraphicsSettings.cameraRelativeLightCulling);
        Note(GraphicsSettings.cameraRelativeShadowCulling);
        Note(GraphicsSettings.realtimeDirectRectangularAreaLights);
        Note(GraphicsSettings.disableBuiltinCustomRenderTextureUpdate);
        Note(GraphicsSettings.logWhenShaderIsCompiled);
        Note((int)GraphicsSettings.defaultGateFitMode);
        Note((int)GraphicsSettings.lightProbeOutsideHullStrategy);
        Note((int)GraphicsSettings.videoShadersIncludeMode);
        if(stage==1){
            var original=GraphicsSettings.defaultGateFitMode;
            GraphicsSettings.defaultGateFitMode=Camera.GateFitMode.Fill;
            var child=new GameObject("Gate");
            var gate=child.AddComponent<Camera>();
            gate.enabled=false;
            Note((int)gate.gateFit);
            gate.gateFit=Camera.GateFitMode.Horizontal;
            GraphicsSettings.defaultGateFitMode=Camera.GateFitMode.Vertical;
            Note((int)gate.gateFit);
            gate.Reset();
            Note((int)gate.gateFit);
            Destroy(child);
            GraphicsSettings.defaultGateFitMode=original;
            GraphicsSettings.cameraRelativeLightCulling=!GraphicsSettings.cameraRelativeLightCulling;
            GraphicsSettings.cameraRelativeShadowCulling=!GraphicsSettings.cameraRelativeShadowCulling;
            GraphicsSettings.lightsUseColorTemperature=false;
            GraphicsSettings.lightsUseLinearIntensity=false;
            Note(GraphicsSettings.lightsUseLinearIntensity);
            Note(GraphicsSettings.lightsUseColorTemperature);
            // A batch player may skip the display. Trigger the same
            // pipeline boundary explicitly, then read immediately.
            RenderFrame();
            Note(GraphicsSettings.lightsUseLinearIntensity);
            Note(GraphicsSettings.lightsUseColorTemperature);
        }
        if(stage==2){
            GraphicsSettings.cameraRelativeLightCulling=!GraphicsSettings.cameraRelativeLightCulling;
            GraphicsSettings.cameraRelativeShadowCulling=!GraphicsSettings.cameraRelativeShadowCulling;
        }
    }

    void Inspect(UniversalRenderPipelineAsset p)
    {
        Note(GraphicsSettings.currentRenderPipeline == p);
        Note(GraphicsSettings.defaultRenderPipeline == p);
        Note((int)p.mainLightRenderingMode); Note((int)p.additionalLightsRenderingMode);
        Note(p.maxAdditionalLightsCount); Note(p.useRenderingLayers); Note(p.supportsLightCookies);
        Note(p.supportsMixedLighting); Note(p.supportsSoftShadows);
        Note(p.supportsMainLightShadows); Note(p.supportsAdditionalLightShadows);
        Note(p.mainLightShadowmapResolution); Note(p.additionalLightsShadowmapResolution);
        Note(p.additionalLightsShadowResolutionTierLow); Note(p.additionalLightsShadowResolutionTierMedium);
        Note(p.additionalLightsShadowResolutionTierHigh);
        Note(p.shadowCascadeCount); Note(p.cascade2Split); Note(p.cascade3Split); Note(p.cascade4Split);
        Note(p.cascadeBorder); Note(p.shadowDistance); Note(p.shadowDepthBias); Note(p.shadowNormalBias);
        Note(p.reflectionProbeBlending); Note(p.reflectionProbeBoxProjection); Note(p.reflectionProbeAtlas);
        Note((int)p.shEvalMode); Note((int)p.lightProbeSystem);
        Note((int)p.probeVolumeMemoryBudget); Note((int)p.probeVolumeBlendingMemoryBudget);
        Note((int)p.probeVolumeSHBands); Note(p.supportProbeVolumeGPUStreaming); Note(p.supportProbeVolumeDiskStreaming);
        Note(p.supportProbeVolumeScenarios); Note(p.supportProbeVolumeScenarioBlending);
        Note(p.supportsTerrainHoles); Note(p.enableLODCrossFade); Note((int)p.lodCrossFadeDitheringType);
        Note(p.renderScale); Note(p.supportsHDR); Note((int)p.hdrColorBufferPrecision); Note(p.msaaSampleCount);
        Note(p.supportsCameraDepthTexture); Note(p.supportsCameraOpaqueTexture); Note((int)p.opaqueDownsampling);
        Note(p.useSRPBatcher);
        Note((int)p.volumeFrameworkUpdateMode); Note(p.useFastSRGBLinearConversion);
        Note(p.allowPostProcessAlphaOutput); Note(p.supportScreenSpaceLensFlare); Note(p.supportDataDrivenLensFlare);
        Note(p.fsrOverrideSharpness); Note(p.fsrSharpness);
        Note((int)p.colorGradingMode); Note(p.colorGradingLutSize);
        Note(p.useAdaptivePerformance); Note(p.conservativeEnclosingSphere); Note(p.numIterationsEnclosingSphere);
        Note(RenderSettings.sun == lamps[0]); Note(RenderSettings.sun == lamps[1]);
        Note(view.renderShadows);
        foreach (Light lamp in lamps)
        {
            Note(lamp.isActiveAndEnabled); Note(lamp.intensity); Note(lamp.renderingLayerMask);
        }
    }

    void Update()
    {
        if (complete || ++tick % 3 != 0) return;
        var p = UniversalRenderPipeline.asset;
        if (!p) { failure = "URP pipeline unavailable"; complete = true; return; }
        switch(stage)
        {
            case 0:
                // Batch players can skip window rendering. Request a
                // real URP frame before querying the global volume stack.
                RenderFrame();
                Check(p.maxAdditionalLightsCount == 2 && lamps.Length == 9, "Initial light budget");
                break;
            case 1:
                p.maxAdditionalLightsCount = -1;
                Check(p.maxAdditionalLightsCount == 0, "Minimum light budget");
                break;
            case 2:
                p.maxAdditionalLightsCount = 32;
                Check(p.maxAdditionalLightsCount == 8, "Maximum light budget");
                RenderSettings.sun = lamps[1];
                break;
            case 3:
                p.maxAdditionalLightsCount = 1;
                lamps[1].enabled = false;
                break;
            case 4:
                view.SetRenderer(1);
                lamps[1].enabled = true;
                view.renderShadows = false;
                break;
            case 5:
                view.SetRenderer(-1);
                view.renderShadows = true;
                RenderSettings.sun = lamps[0];
                lamps[3].renderingLayerMask = 3;
                p.shadowDistance = -5;
                p.shadowNormalBias = -1;
                p.shadowDepthBias = 14;
                p.shadowCascadeCount = 3;
                p.cascade3Split = new Vector2(.15f,.5f);
                p.cascadeBorder = .18f;
                break;
            case 6:
                bool caught = false;
                try { p.shadowCascadeCount = 5; } catch (ArgumentException) { caught = true; }
                Check(caught && p.shadowCascadeCount == 3, "Cascade validation");
                p.cascade4Split = new Vector3(.1f,.3f,.6f);
                p.cascade2Split = .175f;
                p.mainLightShadowmapResolution = 512;
                p.additionalLightsShadowmapResolution = 1024;
                p.colorGradingLutSize = 9;
                break;
            case 7:
                p.colorGradingLutSize = 96;
                p.fsrOverrideSharpness = !p.fsrOverrideSharpness;
                p.fsrSharpness = .33f;
                p.numIterationsEnclosingSphere = 9;
                p.conservativeEnclosingSphere = true;
                p.useAdaptivePerformance = !p.useAdaptivePerformance;
                break;
            case 8:
                p.maxAdditionalLightsCount = 8;
                p.renderScale = .85f;
                p.colorGradingLutSize = 32;
                p.shadowDistance = 32;
                break;
            case 9:
                surface.SetColor("_Color", new Color(.875f, .15625f, .25f, .5f));
                surface.SetTextureOffset("_MainTex", new Vector2(.125f, .25f));
                surface.SetTextureScale("_MainTex", new Vector2(.25f, .5f));
                break;
            case 10:
                surface.color = new Color(.125f, .625f, .9375f, 1);
                surface.SetFloat("_Smoothness", .625f);
                surface.mainTextureOffset = new Vector2(.375f, .625f);
                surface.mainTextureScale = new Vector2(.75f, .875f);
                break;
            case 11:
                var baseline = new Material(surface);
                var mix = new Material(surface);
                mix.SetColor("_Color", Color.white);
                mix.SetColor("_BaseColor", new Color(.9375f, .5f, .15f));
                mix.SetFloat("_Smoothness", .125f);
                surface.Lerp(baseline, mix, .375f);
                Destroy(baseline); Destroy(mix);
                break;
        }
        if(stage>=12)InspectVolume();
        ReadSurface();
        GraphicsProfile(p);
        Inspect(p);
        End();
        complete = stage == sections.Length;
    }
}
