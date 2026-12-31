using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Playables;

namespace PolySpecs.Checks
{
    public sealed class GraphProbe : MonoBehaviour
    {
        // Both the Unity reference and the export write this exact stream.
        public static List<int> samples;
        static ulong firstFrame;
        public static void Number(double value) => samples.Add(Mathf.RoundToInt((float)value * 1000));

        public class Counter : PlayableBehaviour
        {
            public int id = 1;
            public int plays;
            public override object Clone()
            {
                var copy=(Counter)base.Clone();
                copy.plays=10;
                return copy;
            }
            public override void OnPlayableCreate(Playable playable) => samples.Add(10 + id);
            public override void OnPlayableDestroy(Playable playable) => samples.Add(20 + id);
            public override void OnGraphStart(Playable playable) => samples.Add(30 + id);
            public override void OnGraphStop(Playable playable) => samples.Add(40 + id);

            void Log(int phase, Playable p, FrameData f)
            {
                samples.Add(phase + id);
                if (firstFrame == 0) firstFrame = f.frameId;
                samples.Add((int)(f.frameId - firstFrame));
                samples.Add((int)f.evaluationType);
                samples.Add((int)f.effectivePlayState);
                samples.Add(f.seekOccurred ? 1 : 0);
                samples.Add(f.timeHeld ? 1 : 0);
                samples.Add(f.timeLooped ? 1 : 0);
                Number(f.deltaTime);
                Number(f.weight);
                Number(f.effectiveWeight);
                Number(f.effectiveSpeed);
                Number(f.effectiveParentSpeed);
                Number(p.GetTime());
                Number(p.GetPreviousTime());
                samples.Add(p.IsDone() ? 1 : 0);
                samples.Add(f.output.IsOutputValid() ? 1 : 0);
            }

            public override void OnBehaviourPlay(Playable p, FrameData f)
            {
                plays++;
                Log(50, p, f);
            }
            public override void OnBehaviourPause(Playable p, FrameData f) => Log(60, p, f);
            public override void PrepareData(Playable p, FrameData f) => Log(70, p, f);
            public override void PrepareFrame(Playable p, FrameData f) => Log(80, p, f);
            public override void ProcessFrame(Playable p, FrameData f, object target)
            {
                Log(90, p, f);
                samples.Add(target is GameObject ? 1 : 0);
            }
        }

        public int phase;
        public List<int> result;
        PlayableGraph graph;
        ScriptPlayableOutput output;
        ScriptPlayable<Counter> parent, left, right;
        public void Start()
        {
            firstFrame = 0;
            samples = result = new List<int>();
            graph = PlayableGraph.Create("Observations");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            parent = ScriptPlayable<Counter>.Create(graph, 2);
            var template = new Counter { id = 2 };
            left = ScriptPlayable<Counter>.Create(graph, template);
            template.id = 3;
            right = ScriptPlayable<Counter>.Create(graph, template);
            template.id = 9;
            samples.Add(left.GetBehaviour().id);
            samples.Add(right.GetBehaviour().id);
            output = ScriptPlayableOutput.Create(graph, "Data");
            output.SetSourcePlayable(parent);
            output.SetUserData(gameObject);
            output.SetReferenceObject(this);
            output.SetWeight(.8f);
            graph.Connect(left, 0, parent, 0);
            parent.SetInputWeight(0, .25f);
            parent.ConnectInput(1, right, 0, .75f);
            parent.SetSpeed(.5);
            right.SetSpeed(2);
            left.SetDuration(.21);
            samples.Add(graph.GetOutput(0).GetUserData() == gameObject ? 1 : 0);
            samples.Add(output.GetReferenceObject() == this ? 1 : 0);
            samples.Add(graph.GetPlayableCount());
            samples.Add(graph.GetOutputCount());
            samples.Add(graph.GetRootPlayableCount());
            samples.Add(output.GetSourcePlayable().Equals(graph.GetRootPlayable(0)) ? 1 : 0);
            samples.Add(((ScriptPlayable<Counter>)parent.GetInput(1)).GetBehaviour().id);
        }

        void Measure(Playable p)
        {
            Number(p.GetPreviousTime());
            Number(p.GetTime());
            Number(p.GetSpeed());
            samples.Add((int)p.GetPlayState());
            samples.Add(p.IsDone() ? 1 : 0);
        }

        // A synchronous Editor trace has no player boundaries between calls.
        // Leave this off for the normal one-phase-per-frame player test.
        public bool singleFrame;
        public void Update()
        {
            if (phase >= 16) return;
            do { Advance(); } while (singleFrame && phase < 16);
        }

        void Advance()
        {
            phase++;
            samples.Add(1000 + phase);
            switch (phase)
            {
                case 2: graph.Play(); break;
                case 3: parent.SetTime(.1); break;
                case 4: left.Pause(); break;
                case 5: parent.SetInputWeight(1, 0); right.SetTime(.17); break;
                case 6: left.Play(); parent.SetInputWeight(right, .45f); break;
                case 7: parent.Pause(); break;
                case 8: parent.Play(); break;
                case 9: parent.SetPropagateSetTime(true); parent.SetTime(.03); break;
                case 10: left.SetDone(false); graph.Stop(); break;
                case 11: graph.Play(); parent.SetSpeed(-1); break;
                case 12: parent.SetSpeed(1); parent.DisconnectInput(1); break;
                case 13: parent.ConnectInput(1, right, 0, 1); break;
                case 14: parent.SetDuration(.18); break;
                case 15: parent.SetInputCount(1); break;
                case 16:
                    samples.Add(parent.GetBehaviour().plays);
                    samples.Add(left.GetBehaviour().plays);
                    samples.Add(right.GetBehaviour().plays);
                    graph.Destroy();
                    samples.Add(graph.IsValid() ? 1 : 0);
                    samples.Add(parent.IsValid() ? 1 : 0);
                    samples.Add(output.IsOutputValid() ? 1 : 0);
                    // Destruction callbacks are deferred to the frame boundary.
                    // Snapshot what the caller observes immediately after Destroy.
                    result = new List<int>(samples);
                    return;
            }
            graph.Evaluate(.125f);
            samples.Add(2000 + phase);
            samples.Add(graph.IsPlaying() ? 1 : 0);
            samples.Add(graph.IsDone() ? 1 : 0);
            samples.Add(graph.GetRootPlayableCount());
            Number(parent.GetInputWeight(0));
            if (parent.GetInputCount() > 1) Number(parent.GetInputWeight(1));
            Measure(parent);
            Measure(left);
            Measure(right);
        }

        public void OnDestroy()
        {
            if (graph.IsValid()) graph.Destroy();
        }
    }
}
