using System;
using UnityEngine;
using UnityEngine.Playables;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OvertureTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[49];
    public float[] samples = new float[6144];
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

    // A cinematic light rig. Its input nodes calculate two independent
    // tracks and an output mixer writes the blended pose to a scene object.
    [Serializable]
    sealed class Cue : PlayableBehaviour
    {
        public float scale = 1, value;
        public int created, entered, started, processed, prepared, primed, paused, stopped, retired;
        public float dt, gain, parentSpeed, speed, weight;
        public bool seek, held, loop;
        public int pass, state, processPass;
        public bool mixer;

        public override void OnPlayableCreate(Playable p) { created++; }
        public override void OnGraphStart(Playable p) { entered++; }
        public override void OnGraphStop(Playable p) { stopped++; }
        public override void OnBehaviourPlay(Playable p, FrameData f) { started++; }
        public override void OnBehaviourPause(Playable p, FrameData f) { paused++; }
        public override void OnPlayableDestroy(Playable p) { retired++; }
        public override void PrepareData(Playable p, FrameData f) { primed++; }
        public override void PrepareFrame(Playable p, FrameData f)
        {
            prepared++;
            dt = f.deltaTime;
            gain = f.effectiveWeight;
            parentSpeed = f.effectiveParentSpeed;
            speed = f.effectiveSpeed;
            seek = f.seekOccurred;
            loop = f.timeLooped;
            held = f.timeHeld;
            weight = f.weight;
            pass = (int)f.evaluationType;
            state = (int)f.effectivePlayState;
            value = (float)p.GetTime() * scale;
        }
        public override void ProcessFrame(Playable p, FrameData f, object target)
        {
            processed++;
            processPass = (int)f.evaluationType;
            if (!mixer) return;
            float amount = 0;
            for (int i = 0; i < p.GetInputCount(); i++)
            {
                var clip = p.GetInput(i);
                if (!clip.IsValid()) continue;
                var cue = ((ScriptPlayable<Cue>)clip).GetBehaviour();
                amount += cue.value * p.GetInputWeight(i);
            }
            var lamp = (Light)target;
            lamp.intensity = 1 + Mathf.Abs(amount);
            lamp.transform.position = new Vector3(amount, 1, 0);
        }
    }

    PlayableGraph graph;
    ScriptPlayable<Cue> first, second, mixer;
    ScriptPlayableOutput output;
    Cue a, b, root;
    Light lamp;

    void Start()
    {
        lamp = new GameObject("Cue light").AddComponent<Light>();
        graph = PlayableGraph.Create("Footlights");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        first = ScriptPlayable<Cue>.Create(graph);
        var pattern = new Cue { scale = -2 };
        second = ScriptPlayable<Cue>.Create(graph, pattern);
        mixer = ScriptPlayable<Cue>.Create(graph, 2);
        a = first.GetBehaviour(); b = second.GetBehaviour(); root = mixer.GetBehaviour();
        Check(a != b && b != pattern && b.scale == -2, "Distinct input instances");
        root.mixer = true;
        mixer.ConnectInput(0, first, 0, .75f);
        mixer.ConnectInput(1, second, 0, .25f);
        first.SetSpeed(.75); second.SetSpeed(1.25);
        output = ScriptPlayableOutput.Create(graph, "Spot");
        output.SetSourcePlayable(mixer);
        output.SetUserData(lamp);
        Check(output.GetUserData() == lamp, "Output binding");
        graph.Play();
    }

    void Record(ScriptPlayable<Cue> handle, Cue cue)
    {
        Note(cue.created); Note(cue.entered); Note(cue.started); Note(cue.processed);
        Note(cue.prepared); Note(cue.primed); Note(cue.paused); Note(cue.stopped); Note(cue.retired);
        Note(cue.dt); Note(cue.gain); Note(cue.parentSpeed); Note(cue.speed); Note(cue.weight);
        Note(cue.seek); Note(cue.held); Note(cue.loop); Note(cue.pass); Note(cue.state); Note(cue.processPass);
        Note(cue.value); Note(handle.IsValid());
        if (!handle.IsValid()) return;
        Note((float)handle.GetTime()); Note((float)handle.GetPreviousTime());
        Note((float)handle.GetSpeed()); Note((int)handle.GetPlayState());
        Note(handle.IsDone()); Note(handle.GetPropagateSetTime()); Note(handle.GetLeadTime());
    }

    void Update()
    {
        if (complete) return;
        int i = stage;
        if (i == sections.Length - 1)
        {
            Record(first, a); Record(second, b); Record(mixer, root);
            Note(graph.IsValid());
            Check(a.retired == 1 && b.retired == 1 && root.retired == 1, "Release each behaviour");
            End();
            complete = true;
            return;
        }
        if (i == 2) first.SetLeadTime(.5f);
        if (i == 4) mixer.SetSpeed(.5);
        if (i == 6) mixer.SetInputWeight(second, .7f);
        if (i == 7) first.Pause();
        if (i == 10) first.Play();
        if (i == 11) second.SetTime(.125);
        if (i == 12) mixer.SetPropagateSetTime(true);
        if (i == 13) mixer.SetTime(.75);
        if (i == 14) mixer.SetPropagateSetTime(false);
        if (i == 15) mixer.DisconnectInput(1);
        if (i == 17) mixer.ConnectInput(1, second, 0, .6f);
        if (i == 18) output.SetWeight(.25f);
        if (i == 19) output.SetWeight(1f);
        if (i == 20) graph.Stop();
        if (i == 21) graph.Play();
        if (i == 23) mixer.SetSpeed(1.5);
        if (i == 25) second.SetSpeed(0);
        if (i == 26) first.SetDuration(first.GetTime() + .03);
        if (i == 28) first.SetDuration(2.0);
        if (i == 29) first.SetTime(.15);
        if (i == 30) first.SetDone(false);
        if (i == 32) second.SetSpeed(-.5);
        if (i == 34) mixer.SetTraversalMode(PlayableTraversalMode.Passthrough);
        if (i == 36) mixer.SetTraversalMode(PlayableTraversalMode.Mix);
        if (i == 37) output.SetSourcePlayable(second);
        if (i == 39) output.SetSourcePlayable(mixer);
        if (i == 40) mixer.Pause();
        if (i == 42) mixer.Play();
        if (i == 43) mixer.SetInputWeight(0, 0);
        if (i == 44) mixer.SetInputWeight(0, .5f);
        if (i == 45) graph.Stop();
        if (i == 46) graph.Play();
        if (i != 20 && i != 45)
            graph.Evaluate(i % 5 == 4 ? 0f : i % 2 == 0 ? 1f/30f : 1f/60f);
        Note(graph.IsPlaying()); Note(graph.GetPlayableCount()); Note(graph.GetRootPlayableCount());
        Note(output.GetWeight()); Note((int)mixer.GetTraversalMode());
        Note(mixer.GetInputWeight(0)); Note(mixer.GetInputWeight(1));
        Note(lamp.intensity); Note(lamp.transform.position);
        Record(first,a); Record(second,b); Record(mixer,root);
        Check(first.IsValid() && mixer.IsValid() && second.IsValid(), "Lost a live playable");
        if (i == 47)
        {
            Check(root.processed > 20 && a.processed > 20 && b.processed > 20, "Incomplete traversal");
            graph.Destroy();
        }
        End();
    }

    void OnDestroy()
    {
        if (graph.IsValid()) graph.Destroy();
    }
}
