using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Profiling;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PendulumTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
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

    const string Outer = "Pendulum.Integrate";
    const string Inner = "Pendulum.Substep";
    readonly List<string> markers = new List<string>();
    Recorder run, nested, copy;
    CustomSampler stamp;
    int position = 16, velocity;

    void Start()
    {
#if PENDULUM_INTEGRATION && PENDULUM_SAMPLING && !UNITY_EDITOR
        Check(true, "Player feature symbols");
        Note(true);
#else
        Check(false, "Player feature symbols");
        Note(false);
#endif
        Note(Profiler.supported);
        stamp = CustomSampler.Create(Inner);
        Note(stamp.isValid);
        var sampler = Sampler.Get(Inner);
        Check(sampler.isValid && sampler.name == Inner, "Custom marker");
        nested = sampler.GetRecorder();
        copy = Recorder.Get(Inner);
        run = Recorder.Get(Outer);
        nested.enabled = true;
        run.enabled = true;
        nested.FilterToCurrentThread();
        Check(run.isValid && nested.isValid && copy.isValid, "Open counters");
        Check(copy.enabled, "Shared counter");
        End();
    }

    void Record(Recorder r)
    {
        Note(r.isValid);
        Note(r.enabled);
        Note(r.sampleBlockCount);
        Note(r.elapsedNanoseconds > 0);
        Note(r.gpuSampleBlockCount);
        Note(r.gpuElapsedNanoseconds > 0);
        Check(r.sampleBlockCount >= 0 && r.elapsedNanoseconds >= 0, "Invalid counter");
    }

    void Update()
    {
        if (complete) return;
        if (stage == 4) copy.enabled = false;
        if (stage == 7) nested.enabled = true;
        if (stage == 9) nested.CollectFromAllThreads();
        if (stage == 11) run.enabled = false;
        if (stage == 13) run.enabled = true;
        Record(run);
        Record(nested);
        Record(copy);
        var marker = Sampler.Get(Outer);
        Note(marker.isValid);
        if (stage == 3 || stage == 14)
        {
            markers.Clear();
            int available = Sampler.GetNames(markers);
            Note(available >= markers.Count);
            // A custom sampler is published at creation. Native BeginSample
            // registration also depends on the player's profiling session.
            Check(markers.Contains(Inner), "Custom marker published");
            Note(markers.Contains(Outer));
        }
        int passes = 1 + stage % 3;
        for (int i = 0; i < passes; i++)
        {
            Profiler.BeginSample(Outer, this);
            for (int j = 0; j < i + 2; j++)
            {
                stamp.Begin();
                for (int t = 0; t < 128; t++)
                {
                    velocity -= position / 8;
                    position += velocity;
                }
                stamp.End();
            }
            Profiler.EndSample();
        }
        Note(position);
        Note(velocity);
        End();
        if (stage == sections.Length)
        {
            nested.enabled = false;
            run.enabled = false;
            complete = true;
        }
    }
}
