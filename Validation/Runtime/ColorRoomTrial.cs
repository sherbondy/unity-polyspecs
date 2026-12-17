using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

// Walk the independent camera trigger through a bounded color volume.
// The chart and view stay still so identical pixels can be compared.
public sealed class ColorRoomTrial : MonoBehaviour
{
    public const int Stages = 17;
    public Camera view;
    public Volume region;
    public int step;
    int updates;

    void Start() => Apply(0);
    void LateUpdate()
    {
        updates++;
        if (updates % 22 == 0 && step + 1 < Stages)
            Apply(step + 1);
    }

    public void Apply(int index)
    {
        step = index;
        var cameraData = view.GetUniversalAdditionalCameraData();
        cameraData.renderPostProcessing = index != 0 && index != Stages - 1;
        transform.position = Vector3.right * (index < 2 ? 4 : index == 2 ? 2 : 0);
        var profile = region.sharedProfile;
        if (!profile.TryGet<ColorAdjustments>(out var color) ||
            !profile.TryGet<ColorCurves>(out var curves) ||
            !profile.TryGet<ColorLookup>(out var lookup) ||
            !profile.TryGet<WhiteBalance>(out var white) ||
            !profile.TryGet<Vignette>(out var vignette) ||
            !profile.TryGet<Tonemapping>(out var tone) ||
            !profile.TryGet<SplitToning>(out var split) ||
            !profile.TryGet<ShadowsMidtonesHighlights>(out var zones) ||
            !profile.TryGet<ChannelMixer>(out var mix) ||
            !profile.TryGet<LiftGammaGain>(out var wheels))
            throw new System.InvalidOperationException("Missing color override");

        color.postExposure.Override(-.55f);
        color.saturation.Override(-32);
        color.contrast.Override(12);
        color.hueShift.Override(16);
        color.colorFilter.Override(new Color(.91f, 1, .98f));
        white.temperature.Override(12);
        white.tint.Override(-7);
        vignette.intensity.Override(index >= 4 ? .31f : 0);
        vignette.rounded.Override(true);
        vignette.smoothness.Override(.62f);
        vignette.center.Override(new Vector2(.57f, .33f));
        tone.mode.Override(index == 12 || index == 15 ? TonemappingMode.ACES :
            index >= 4 && index < 12 ? TonemappingMode.Neutral : TonemappingMode.None);
        bool tinted = index >= 13;
        split.shadows.Override(tinted ? new Color(.42f, .47f, .56f) : Color.gray);
        split.highlights.Override(tinted ? new Color(.57f, .5f, .43f) : Color.gray);
        split.balance.Override(tinted ? 8 : 0);
        zones.shadows.Override(new Vector4(1, 1, 1, index >= 14 ? -.05f : 0));
        zones.highlights.Override(new Vector4(1, 1, 1, index >= 14 ? .03f : 0));
        mix.redOutRedIn.Override(index == 5 ? 75 : 100);
        mix.redOutBlueIn.Override(index == 5 ? 25 : 0);
        wheels.lift.Override(new Vector4(1, 1, 1, index == 5 ? .015f : 0));
        wheels.gain.Override(new Vector4(1, .95f, 1, index == 5 ? -.12f : 0));
        bool grade = index >= 6 && index <= 9;
        curves.master.overrideState = curves.blue.overrideState = grade;
        curves.hueVsSat.overrideState = curves.satVsSat.overrideState = grade;
        curves.hueVsHue.overrideState = curves.lumVsSat.overrideState = grade;
        curves.red.overrideState = index >= 7 && grade;
        if (index == 7)
        {
            var bounds = Vector2.up;
            var ramp = new TextureCurve(AnimationCurve.Linear(0, 0, 1, 1), 0, false, bounds);
            int mid = ramp.AddKey(.5f, .24f);
            ramp.SmoothTangents(mid, 0);
            if (ramp.Evaluate(.5f) != .24f || ramp.length != 3 || mid != 1)
                throw new System.InvalidOperationException("Runtime color ramp");
            curves.red.Override(ramp);
        }
        if (index == 8)
        {
            var ramp = curves.red.value;
            var key = ramp[1];
            key.value = .81f;
            if (ramp.MoveKey(1, key) != 1)
                throw new System.InvalidOperationException("Ramp key");
            ramp.SetDirty();
            var image = ramp.GetTexture();
            if (image.width != 128 || image.height != 1 || Mathf.Abs(image.GetPixel(64, 0).r - .81f) > .002f)
                throw new System.InvalidOperationException("Ramp texture");
        }
        if (index == 9)
        {
            var ramp = curves.red.value;
            ramp.RemoveKey(1);
            ramp.Release();
        }
        lookup.texture.overrideState = index == 10 || index == 11;
        lookup.contribution.Override(index == 10 ? .65f : index == 11 ? 1 : 0);
        if (lookup.texture.overrideState && (!lookup.ValidateLUT() || !lookup.IsActive()))
            throw new System.InvalidOperationException("Lookup texture");
    }
}
