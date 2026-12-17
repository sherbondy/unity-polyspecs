using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

// Compare a known RGB field through a rotating sequence of optical effects.
public sealed class LensOpticsTrial : MonoBehaviour
{
    public const int Stages = 10;
    public VolumeProfile settings;
    public Camera view;
    public int step;
    int updates;

    void Start() => Apply(0);
    void LateUpdate()
    {
        if (++updates % 22 == 0 && step + 1 < Stages) Apply(step + 1);
    }

    public void Apply(int index)
    {
        step = index;
        settings.TryGet(out LensDistortion lens);
        settings.TryGet(out PaniniProjection wide);
        settings.TryGet(out ChromaticAberration fringe);
        view.fieldOfView = index == 8 ? 103 : 84;
        view.GetUniversalAdditionalCameraData().renderPostProcessing = index != 0 && index != 9;
        wide.distance.Override(index == 1 ? .55f : index == 2 || index == 8 ? 1 : index == 7 ? .85f : 0);
        wide.cropToFit.Override(index == 2 ? .15f : index == 8 ? .85f : 1);
        lens.center.Override(new Vector2(.51f, .48f));
        lens.xMultiplier.Override(.88f);
        lens.yMultiplier.Override(.75f);
        lens.scale.Override(index == 4 || index == 6 ? 1.15f : 1);
        lens.intensity.Override(index == 3 ? .61f : index == 4 || index == 6 ? -.4f : index == 7 ? .35f : 0);
        fringe.intensity.Override(index == 5 || index == 6 ? 1 : index == 7 ? .5f : 0);
    }
}
