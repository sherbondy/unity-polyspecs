using System;
using UnityEngine;
using UnityEngine.ParticleSystemJobs;
using System.Collections.Generic;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SpindriftTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[3];
    public float[] samples = new float[1500];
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

    public ParticleSystem source;

    bool ready, ran;
    const int Total = 7;

    public struct Place : IJobParticleSystem
    {
        public void Execute(ParticleSystemJobData data)
        {
            var points = data.positions;
            var size = data.sizes;
            var paint = data.startColors;
            var seeds = data.randomSeeds;
            for (int i = 0; i < data.count; i++)
            {
                points[i] = new Vector3(i, 2 * i, 3 * i);
                size[i] = new Vector3(.5f, .25f, .125f) * (i + 1);
                paint[i] = new Color32((byte)(i + 1), 2, 4, 255);
                seeds[i] = (uint)(100 + i);
            }
        }
    }

    public struct Turn : IJobParticleSystemParallelFor
    {
        public void Execute(ParticleSystemJobData data, int index)
        {
            var points = data.positions;
            var first = data.customData1;
            var pose = data.rotations;
            var scale = data.sizes[index];
            var p = points[index];
            first[index] = new Vector4(p.x, p.y, data.randomSeeds[index], scale.z);
            points[index] = new Vector3(p.y + 1, p.x - 1, p.z);
            pose[index] = new Vector3(index * .125f, .125f, .25f);
        }
    }

    public struct Annotate : IJobParticleSystemParallelForBatch
    {
        public void Execute(ParticleSystemJobData data, int start, int count)
        {
            var annotations = data.customData2;
            var paint = data.startColors;
            for (int i = start; i < start + count; ++i)
            {
                var shade = paint[i];
                var stamp = data.customData1[i];
                annotations[i] = new Vector4(stamp.w, data.positions[i].y, data.rotations[i].z, shade.r);
                shade.b = (byte)(100 + stamp.x);
                paint[i] = shade;
            }
        }
    }

    void Start()
    {
        IJobParticleSystemExtensions.EarlyJobInit<Place>();
        IJobParticleSystemParallelForExtensions.EarlyJobInit<Turn>();
        IJobParticleSystemParallelForBatchExtensions.EarlyJobInit<Annotate>();
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = source.main;
        main.loop = false;
        main.startSize3D = true;
        main.startRotation3D = true;
        main.startLifetime = 6;
        main.startSpeed = 0;
        var shape = source.shape;
        var emission = source.emission;
        shape.enabled = false;
        emission.enabled = false;
        source.randomSeed = 7;
        source.Play(false);
        source.Emit(Total);
        var zero = new List<Vector4>();
        for (int i = 0; i < Total; ++i) zero.Add(Vector4.zero);
        source.SetCustomParticleData(zero, ParticleSystemCustomData.Custom1);
        source.SetCustomParticleData(zero, ParticleSystemCustomData.Custom2);
        Note(source.particleCount);
        Check(source.particleCount == Total, "Created an uneven batch");
        End();
        ready = true;
    }

    void OnParticleUpdateJobScheduled()
    {
        if (!ready) return;
        ready = false;
        var placement = new Place().Schedule(source);
        var rotations = new Turn().Schedule(source, 2, placement);
        new Annotate().ScheduleBatch(source, 3, rotations);
        ran = true;
    }

    void Update()
    {
        if (!ran || complete) return;
        source.Pause(false);
        var data = new PS.Particle[Total];
        int n = source.GetParticles(data);
        Check(n == Total, "Read all outputs after the dependency chain");
        for (int i = 0; i < n; ++i)
        {
            var p = data[i];
            Note(p.position); Note(p.startSize3D); Note(p.rotation3D);
            Note(p.startColor.r); Note(p.startColor.g); Note(p.startColor.b); Note(p.startColor.a);
            Note(p.randomSeed);
            Check(p.startColor.b == 100 + i, "Final job reads the earlier streams");
        }
        End();
        foreach (var channel in new[] { ParticleSystemCustomData.Custom1, ParticleSystemCustomData.Custom2 })
        {
            var output = new List<Vector4>();
            Check(source.GetCustomParticleData(output, channel) == Total, "All custom data available");
            foreach (var q in output) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
        }
        End();
        complete = true;
    }
}
