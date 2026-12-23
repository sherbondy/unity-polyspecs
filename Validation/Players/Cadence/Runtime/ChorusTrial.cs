using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

// Compare data read through the public APIs and the resulting Transform.
// Each graph targets a different rig so destruction timing cannot hide writes.
public sealed class ChorusTrial : MonoBehaviour
{
    public Animator actor;
    public Animator[] rigs;
    public Transform[] tips;
    public AnimationClip low, high;
    public Animation legacy;
    public RuntimeAnimatorController machine;
    public float[] readings = new float[512];
    public int count, phase;
    public int[] clipEvents = new int[5];
    public bool complete;
    public int[] marks = new int[16];
    int frame, cues, oldCues;

    void Awake() => Time.captureFramerate = 60;
    void Put(float n) => readings[count++] = n;
    void Flag(bool value) => Put(value ? 1 : 0);
    void Mark() => marks[phase++] = count;

    void Parameter(AnimatorControllerParameter p)
    {
        Flag(p.name == "");
        Flag(Animator.StringToHash(p.name) == p.nameHash);
        Put((int)p.type);
        Put(p.defaultFloat);
        Put(p.defaultInt);
        Flag(p.defaultBool);
        Flag(p.GetHashCode() == p.name.GetHashCode());
    }

    void Parameters()
    {
        var a = new AnimatorControllerParameter();
        var b = new AnimatorControllerParameter();
        Parameter(a);
        Flag(a.Equals(b));
        a.type = AnimatorControllerParameterType.Int;
        Flag(a.Equals(b));
        b.type = a.type;
        Flag(a.Equals(b));
        a.defaultBool = true;
        Flag(a.Equals(b));
        b.defaultBool = a.defaultBool;
        a.defaultFloat = -4.25f;
        Flag(a.Equals(b));
        b.defaultFloat = a.defaultFloat;
        a.defaultInt = 37;
        Flag(a.Equals(b));
        b.defaultInt = a.defaultInt;
        Flag(a.Equals(b));
        Flag(a.Equals(null));
        Flag(a.Equals(actor));
        Parameter(a);
        Put(actor.parameterCount);
        foreach (var p in actor.parameters) Parameter(p);
        var copy = actor.GetParameter(0);
        Flag(copy.Equals(actor.GetParameter(0)));
        copy.defaultFloat = 200;
        Parameter(actor.GetParameter(0));
        Put(actor.GetFloat("Speed"));
        Mark();
    }

    void Output(AnimationPlayableOutput output, Animator target)
    {
        Flag(output.GetTarget() == target);
        Put(output.GetWeight());
        Put(output.GetSortingOrder());
        Put((int)output.GetAnimationStreamSource());
    }

    void Graph(PlayableGraph g, Animator target)
    {
        Flag(g.IsValid());
        if (!g.IsValid()) return;
        Flag(g.IsPlaying());
        Put(g.GetPlayableCount());
        Put(g.GetRootPlayableCount());
        Put(g.GetOutputCount());
        Put((int)g.GetTimeUpdateMode());
        if (g.GetOutputCount() > 0)
            Output((AnimationPlayableOutput)g.GetOutput(0), target);
    }

    void Controller()
    {
        actor.Update(0);
        Flag(actor.isInitialized);
        Flag(actor.hasBoundPlayables);
        Graph(actor.playableGraph, actor);
        Graph(rigs[0].playableGraph, rigs[0]);
        Mark();
    }

    void Clip()
    {
        var a = rigs[0];
        var clip = AnimationPlayableUtilities.PlayClip(a, low, out var graph);
        Flag(clip.GetAnimationClip() == low);
        Flag(clip.GetApplyFootIK());
        Graph(graph, a);
        Graph(a.playableGraph, a);
        Flag(a.hasBoundPlayables);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        clip.SetTime(.25);
        graph.Evaluate(0);
        Put(tips[0].localPosition.x);
        graph.Evaluate(.125f);
        Put(tips[0].localPosition.x);
        graph.Destroy();
        Mark();
    }

    void Mix(bool layered)
    {
        int i = layered ? 2 : 1;
        var a = rigs[i];
        PlayableGraph graph;
        Playable mix;
        if (layered) mix = AnimationPlayableUtilities.PlayLayerMixer(a, 2, out graph);
        else mix = AnimationPlayableUtilities.PlayMixer(a, 2, out graph);
        Graph(graph, a);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var first = AnimationClipPlayable.Create(graph, low);
        var second = AnimationClipPlayable.Create(graph, high);
        Flag(graph.Connect(first, 0, mix, 0));
        Flag(graph.Connect(second, 0, mix, 1));
        first.SetTime(.5);
        second.SetTime(.25);
        for (int n = 0; n <= 4; n++)
        {
            mix.SetInputWeight(0, layered ? 1 : 1 - .25f*n);
            mix.SetInputWeight(1, .25f*n);
            graph.Evaluate(0);
            Put(tips[i].localPosition.x);
        }
        graph.Destroy();
        Mark();
    }

    void Slots(Playable controller)
    {
        var layers = controller.GetInput(0);
        var mix = layers.GetInput(0);
        Put(controller.GetInputCount());
        Put(layers.GetInputCount());
        Put(mix.GetInputCount());
        Put(layers.GetInputWeight(0));
        for (int i = 0; i < 2; i++)
        {
            var selected = mix.GetInput(i);
            float weight = mix.GetInputWeight(i);
            Put(weight);
            Put(selected.GetInputCount());
            Put(selected.GetInputWeight(0));
            var clip = (AnimationClipPlayable)selected.GetInput(0);
            Flag(clip.GetAnimationClip() == low);
            Flag(clip.GetAnimationClip() == high);
            Put((float)clip.GetTime());
        }
        Put(tips[3].localPosition.x);
    }

    void State()
    {
        var ctl = AnimationPlayableUtilities.PlayAnimatorController(rigs[3], machine, out var graph);
        Graph(graph, rigs[3]);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        graph.Evaluate(0);
        Put(ctl.GetParameterCount());
        Put(ctl.GetFloat("Speed"));
        ctl.SetFloat("Speed", 5.25f);
        Put(ctl.GetFloat("Speed"));
        Put(actor.GetFloat("Speed"));
        Flag(ctl.GetCurrentAnimatorStateInfo(0).IsName("Beat"));
        Slots(ctl);
        graph.Evaluate(.125f);
        Slots(ctl);
        ctl.CrossFade("Rise", .5f, 0, 0);
        graph.Evaluate(.125f);
        Slots(ctl);
        graph.Evaluate(.125f);
        Slots(ctl);
        graph.Evaluate(.375f);
        Slots(ctl);
        graph.Destroy();
        Mark();
    }

    void LayerOutputs()
    {
        var graph = PlayableGraph.Create("Two outputs");
        var a = rigs[4];
        var lo = AnimationClipPlayable.Create(graph, low);
        var hi = AnimationClipPlayable.Create(graph, high);
        AnimationPlayableUtilities.Play(a, lo, graph);
        Graph(graph, a);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var first = (AnimationPlayableOutput)graph.GetOutput(0);
        var second = AnimationPlayableOutput.Create(graph, "Other", a);
        second.SetSourcePlayable(hi);
        Output(second, a);
        lo.SetTime(.25);
        hi.SetTime(.5);
        first.SetSortingOrder(5);
        second.SetSortingOrder(12);
        for (int i = 0; i < 2; i++)
        {
            second.SetAnimationStreamSource(i==0 ? AnimationStreamSource.DefaultValues : AnimationStreamSource.PreviousInputs);
            Output(first, a);
            Output(second, a);
            for (int n = 0; n <= 4; n++)
            {
                second.SetWeight(n*.25f);
                graph.Evaluate(0);
                Put(tips[4].localPosition.x);
            }
        }
        second.SetSortingOrder(1);
        second.SetWeight(.75f);
        first.SetWeight(.25f);
        first.SetAnimationStreamSource(AnimationStreamSource.PreviousInputs);
        graph.Evaluate(0);
        Output(first, a);
        Output(second, a);
        Put(tips[4].localPosition.x);
        graph.Destroy();
        Mark();
    }

    public void Heard(AnimationEventInfo e)
    {
        if (e.isFiredByLegacy) oldCues++;
        else cues++;
        Flag(e.isFiredByAnimator);
        Flag(e.isFiredByLegacy);
        Flag(e.functionName == "Hear");
        Put(e.time);
        Put(e.floatParameter);
        Put(e.intParameter);
        Flag(e.stringParameter == "pulse");
        Flag(e.objectReferenceParameter == high);
        if (e.isFiredByLegacy)
        {
            Flag(e.animationState.clip == legacy.clip);
        }
        else
        {
            Flag(e.animatorClipInfo.clip == low);
            Put(e.animatorClipInfo.weight);
            Flag(e.animatorStateInfo.IsName("Beat"));
        }
    }

    void Start()
    {
        Parameters();
        Controller();
        Clip();
        Mix(false);
        Mix(true);
        State();
        LayerOutputs();
        legacy.Play();
    }

    void LateUpdate()
    {
        frame++;
        if (frame != 36) return;
        foreach (int total in clipEvents) Put(total);
        Put(cues);
        Put(oldCues);
        Mark();
        complete = true;
    }
}
