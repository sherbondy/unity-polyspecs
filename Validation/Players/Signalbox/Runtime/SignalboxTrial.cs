using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Playables;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SignalboxTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[24];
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

    // Drive a signal arm from two independently timed cues. Both Prepare
    // and Process are observed so the comparison catches traversal errors.
    public sealed class Signal : PlayableBehaviour
    {
        public int side, created, started, played, paused, stopped, prepared, processed, released;
        public float height, weight, effective, speed, parentSpeed, delta;
        public int state, evaluation, input;
        public bool seeking, target;
        public override void OnPlayableCreate(Playable p)
        {
            base.OnPlayableCreate(p);
            created++;
            input = p.GetInputCount();
        }
        public override void OnGraphStart(Playable p)
        {
            base.OnGraphStart(p);
            started++;
        }
        public override void OnBehaviourPlay(Playable p, FrameData data)
        {
            base.OnBehaviourPlay(p, data);
            played++;
        }
        public override void OnBehaviourPause(Playable p, FrameData data) { paused++; }
        public override void OnGraphStop(Playable p) { stopped++; }
        public override void OnPlayableDestroy(Playable p) { released++; }
        public override void PrepareFrame(Playable p, FrameData data)
        {
            base.PrepareFrame(p, data);
            prepared++;
            speed = data.effectiveSpeed;
            parentSpeed = data.effectiveParentSpeed;
            weight = data.weight;
            effective = data.effectiveWeight;
            delta = data.deltaTime;
            seeking = data.seekOccurred;
            state = (int)data.effectivePlayState;
            if (side != 0) height = side * (float)p.GetTime();
        }
        public override void ProcessFrame(Playable p, FrameData data, object receiver)
        {
            processed++;
            evaluation = (int)data.evaluationType;
            var arm = receiver as Transform;
            target = arm != null;
            if (side != 0 || !target) return;
            height = 0;
            for (int i = 0; i < p.GetInputCount(); i++)
            {
                var clip = p.GetInput(i);
                if (clip.IsNull()) continue;
                height += ((ScriptPlayable<Signal>)clip).GetBehaviour().height * p.GetInputWeight(i);
            }
            arm.localPosition = Vector3.up * height;
        }
    }

    PlayableGraph graph;
    ScriptPlayable<Signal> left, right, mixer;
    ScriptPlayableOutput output;
    Signal a, b, both;
    void Start()
    {
        graph = PlayableGraph.Create("Crossing");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var cue = new Signal { side = -1 };
        left = ScriptPlayable<Signal>.Create(graph, cue);
        cue.side = 1;
        right = ScriptPlayable<Signal>.Create(graph, cue);
        mixer = ScriptPlayable<Signal>.Create(graph, 2);
        a = left.GetBehaviour(); b = right.GetBehaviour(); both = mixer.GetBehaviour();
        Check(a != b && b != cue && a.side == -1 && b.side == 1, "Independent cues");
        Check(graph.Connect(left, 0, mixer, 0) && graph.Connect(right, 0, mixer, 1), "Connections");
        output = ScriptPlayableOutput.Create(graph, "Arm");
        output.SetSourcePlayable(mixer);
        output.SetSourceOutputPort(0);
        output.SetUserData(transform);
        left.SetSpeed(.5); right.SetSpeed(2);
        graph.Play();
    }
    void Read(Playable p, Signal x)
    {
        Note(x.side); Note(x.created); Note(x.input); Note(x.started); Note(x.played);
        Note(x.paused); Note(x.stopped); Note(x.released); Note(x.prepared); Note(x.processed);
        Note(x.target); Note(x.seeking); Note(x.evaluation); Note(x.state);
        Note(x.weight); Note(x.effective); Note(x.speed); Note(x.parentSpeed);
        Note(x.delta); Note(x.height);
        Note((float)p.GetTime()); Note((float)p.GetPreviousTime()); Note((int)p.GetPlayState());
    }
    void Update()
    {
        if (complete) return;
        float blend = stage % 5 * .25f;
        mixer.SetInputWeight(0, 1 - blend); mixer.SetInputWeight(1, blend);
        switch (stage)
        {
            case 2: mixer.SetSpeed(.5); break;
            case 4: right.SetTime(1.25); break;
            case 6: left.Pause(); break;
            case 8: left.Play(); break;
            case 9: mixer.SetPropagateSetTime(true); mixer.SetTime(.5); break;
            case 11: output.SetWeight(.625f); break;
            case 12: graph.Disconnect(mixer, 1); break;
            case 14: Check(graph.Connect(right, 0, mixer, 1), "Reconnected"); break;
            case 16: graph.Stop(); break;
            case 18: graph.Play(); break;
            case 20: mixer.Pause(); break;
            case 22: mixer.Play(); break;
        }
        graph.Evaluate(stage % 4 == 3 ? 0 : .125f);
        Playable root = mixer;
        Check(root.GetGraph().IsValid() && output.GetSourcePlayable().Equals(root), "Source");
        Note(graph.IsPlaying()); Note(graph.GetRootPlayableCount()); Note(graph.GetPlayableCount());
        Note(root.Equals(graph.GetRootPlayable(0))); Note(mixer.GetInput(1).Equals(Playable.Null));
        Note(output.GetSourceOutputPort()); Note(output.GetWeight()); Note(transform.localPosition.y);
        Read(left, a); Read(right, b); Read(root, both);
        End();
        if (stage == sections.Length) { complete = true; graph.Destroy(); }
    }
}
