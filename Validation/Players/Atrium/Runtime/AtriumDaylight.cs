using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

[Serializable, VolumeComponentMenu("Atrium/Daylight")]
[SupportedOnRenderPipeline(typeof(UniversalRenderPipelineAsset))]
public sealed class AtriumDaylight : VolumeComponent
{
    [Serializable]
    public sealed class Gain : VolumeParameter<float>
    {
        public float curvature = 1;
        public Gain(float initial) : base(initial, false) { }
        public override void Interp(float from, float to, float t)
        {
            m_Value = from + (to - from) * (t + curvature * t * (t - 1f));
        }
    }

    [Serializable]
    public sealed class Trim
    {
        public ClampedFloatParameter contrast = new ClampedFloatParameter(.25f, 0f, .75f);
        public BoolParameter lights = new BoolParameter(false);
    }

    public Gain strength = new Gain(.25f);
    public ColorParameter tint = new ColorParameter(Color.white);
    [SerializeField] Trim trim = new Trim();
    public Trim Detail => trim;
    [NonSerialized] public int edits;
    public override void Override(VolumeComponent state, float t)
    {
        edits++;
        base.Override(state, t*t);
    }
}
