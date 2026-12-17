using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

public sealed class HighVolumeTrial : MonoBehaviour
{
    public Volume room;
    public int checks;
    public string summary;

    void Check(bool result)
    {
        if (!result) throw new InvalidOperationException("HighVolume step " + checks);
        checks++;
    }

    public void Evaluate()
    {
        Check(room != null && room.isGlobal);
        var shared = room.sharedProfile;
        Check(shared != null && shared.components.Count == 2);
        Check(shared.TryGet(out Bloom glow));
        Check(shared.TryGet(out VisualEnvironment sky));
        Check(glow.parameters.Count == 11);
        Check(sky.parameters.Count == 10);
        Check(glow.intensity.overrideState && glow.intensity.value == .75f);
        Check(glow.threshold.overrideState && glow.threshold.value == 2);
        Check(!glow.scatter.overrideState && glow.scatter.value == .7f);
        Check(glow.anamorphic.overrideState && !glow.anamorphic.value);
        Check(sky.skyType.value == 3 && sky.skyType.overrideState);
        Check(sky.windSpeed.value == 18 && sky.windSpeed.overrideState);
        Check(!room.HasInstantiatedProfile());
        var local = room.profile;
        Check(room.HasInstantiatedProfile() && local != shared && local == room.profile);
        Check(local.TryGet(out Bloom target) && target != glow);
        Check(local.TryGet(out VisualEnvironment place) && place != sky);
        target.SetAllOverridesTo(false);
        Check(!target.AnyPropertiesIsOverridden());
        target.intensity.value = -10;
        Check(target.intensity.value == 0);
        target.scatter.value = 2;
        Check(target.scatter.value == 1);
        target.threshold.value = 8;
        target.anamorphic.value = true;
        glow.Override(target, .5f);
        Check(target.intensity.value == .375f && target.intensity.overrideState);
        Check(target.threshold.value == 5 && target.threshold.overrideState);
        Check(target.scatter.value == 1 && !target.scatter.overrideState);
        Check(!target.anamorphic.value && target.anamorphic.overrideState);
        Check(target.AnyPropertiesIsOverridden());
        place.windSpeed.Override(2);
        place.skyType.Override(7);
        sky.Override(place, .25f);
        Check(place.windSpeed.value == 6);
        Check(place.skyType.value == 3);
        Check(sky.windSpeed.value == 18 && glow.intensity.value == .75f);
        Check(glow.parameters.Count == target.parameters.Count);
        local.Remove<Bloom>();
        Check(!local.Has<Bloom>() && shared.Has<Bloom>());
        Check(local.components.Count == 1 && shared.components.Count == 2);
        summary = "HighVolume PASS";
    }
    void Start() => Evaluate();
}
