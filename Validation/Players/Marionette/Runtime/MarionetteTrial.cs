using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Animations;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MarionetteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[40];
    public float[] samples = new float[6000];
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

    public Animator carriage;
    public Transform hook;
    public RuntimeAnimatorController controller;
    public AnimationClip brake, hoist;
    PlayableGraph graph;
    AnimatorControllerPlayable machine;
    AnimationClipPlayable overhead, stop;
    AnimationMixerPlayable drive;
    AnimationLayerMixerPlayable layers;
    int raised;
    void Start()
    {
        graph = PlayableGraph.Create("Dock crane");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        machine = AnimatorControllerPlayable.Create(graph, controller);
        drive = AnimationMixerPlayable.Create(graph, 2);
        stop = AnimationClipPlayable.Create(graph, brake);
        drive.ConnectInput(0, machine, 0, 1);
        drive.ConnectInput(1, stop, 0, 0);
        layers = AnimationLayerMixerPlayable.Create(graph, 2);
        layers.ConnectInput(0, drive, 0, 1);
        overhead = AnimationClipPlayable.Create(graph, hoist);
        layers.ConnectInput(1, overhead, 0, .5f);
        layers.SetLayerAdditive(1, true);
        AnimationPlayableOutput.Create(graph, "Carrier", carriage).SetSourcePlayable(layers);
        raised = Animator.StringToHash("Raised");
        graph.Play();
        Check(machine.GetParameterCount() == 2, "Two commands");
        var gate = machine.GetParameter(0);
        Check(gate.type == AnimatorControllerParameterType.Bool && gate.name == "Raised", "Gate");
        Check(machine.GetParameter(1).type == AnimatorControllerParameterType.Trigger, "Trigger");
    }
    void Update()
    {
        if (complete) return;
        switch (stage)
        {
            case 2: machine.SetBool(raised, true); machine.SetTrigger("Move"); machine.ResetTrigger("Move"); break;
            case 5: machine.SetTrigger("Move"); break;
            case 9: layers.SetLayerAdditive(1, false); break;
            case 13: layers.SetLayerAdditive(1, true); break;
            case 15: machine.SetBool("Raised", false); break;
            case 18: overhead.SetTime(.125); break;
            case 21: machine.SetTrigger("Move"); break;
            case 24: machine.SetBool("Raised", true); break;
            case 27: stop.SetTime(.25); break;
            case 30: layers.SetSpeed(.5); break;
            case 33: machine.SetBool(raised, false); break;
            case 35: layers.SetSpeed(1); break;
        }
        var braking = (stage / 5 % 3) * .25f;
        drive.SetInputWeight(1, braking);
        drive.SetInputWeight(0, 1 - braking);
        layers.SetInputWeight(1, .25f + .25f * (stage % 3));
        graph.Evaluate(.0625f);
        var now = machine.GetCurrentAnimatorStateInfo(0);
        Note(now.IsName("Out")); Note(now.IsName("Back")); Note(now.normalizedTime);
        Note(machine.IsInTransition(0)); Note(machine.GetBool(raised));
        var target = machine.GetNextAnimatorStateInfo(0);
        Note(target.IsName("Out")); Note(target.IsName("Back")); Note(target.normalizedTime);
        Note(layers.IsLayerAdditive(1)); Note(drive.GetInputWeight(0)); Note(layers.GetInputWeight(1));
        Note((float)overhead.GetTime()); Note((float)machine.GetTime());
        Note(hook.localPosition); Note(hook.localScale);
        End();
        if (stage == sections.Length) { complete = true; graph.Destroy(); }
    }
}
