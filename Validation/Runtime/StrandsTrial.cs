#if UNITY_6000_7_OR_NEWER
using UnityEngine;

// Replace only the operator's slider and handle movement. The sample
// scripts still create the graph, allocate jobs and own every calculation.
[DefaultExecutionOrder(-28000)]
public sealed class StrandsTrial : MonoBehaviour
{
    public const int Frames = 192;
    public string experiment;
    public Animator rig;
    public Transform[] joints;
    public int frame;
    public Transform input;
    public Vector3 rest;
    public string failure;
    SimpleMixer mix;
    WeightedMaskMixer mask;

    void Start()
    {
        mix = rig.GetComponent<SimpleMixer>();
        mask = rig.GetComponent<WeightedMaskMixer>();
    }

    void Update()
    {
        if (frame >= Frames) return;
        frame++;
        float u = (frame - 1) * (1f / (Frames - 1));
        float weight = u < .5f ? 2 * u : 2 - 2 * u;
        if (mix) { mix.weight = weight; return; }
        if (mask) { mask.weight = weight; return; }
        if (frame < 12) return;
        if (frame == 12)
        {
            if (experiment == "Damping") input = rig.transform;
            else
            {
                string target;
                if (experiment == "FullBodyIK") target = "RightHandEffector";
                else if (experiment == "TwoBoneIK") target = "Effector_" + rig.GetComponent<TwoBoneIK>().endJoint.name;
                else target = "Effector_" + rig.GetComponent<LookAt>().joint.name;
                var go = GameObject.Find(target);
                if (!go) { failure = "missing effector"; return; }
                input = go.transform;
            }
            rest = input.position;
        }
        if (input)
        {
            float t = (frame - 12) * (Mathf.PI / 90);
            float d = experiment == "LookAt" || experiment == "Damping" ? .35f : .085f;
            input.position = rest + new Vector3(d * Mathf.Sin(2*t), d * (1 - Mathf.Cos(t)), d * .3f * Mathf.Sin(t));
        }
    }
}
#endif
