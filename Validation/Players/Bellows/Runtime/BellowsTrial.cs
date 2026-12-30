using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BellowsTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
    public float[] samples = new float[8192];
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

    ParticleSystem Make(bool loop, float delay, bool enable)
    {
        var ps = new GameObject("Pool").AddComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed = false;
        ps.randomSeed = 123;
        var main = ps.main;
        main.loop = loop;
        main.playOnAwake = false;
        main.startDelay = delay;
        main.startLifetime = 1.25f;
        main.duration = .5f;
        main.startSpeed = 1;
        var emit = ps.emission;
        emit.rateOverTime = 8;
        emit.enabled = enable;
        var shape = ps.shape;
        shape.enabled = false;
        return ps;
    }

    readonly ParticleSystem.Particle[] pool = new ParticleSystem.Particle[32];
    void Record(ParticleSystem ps)
    {
        Note(ps.isPlaying); Note(ps.isEmitting); Note(ps.isPaused); Note(ps.isStopped);
        Note(ps.time); Note(ps.totalTime); Note(ps.IsAlive(false));
        int count = ps.GetParticles(pool);
        Check(ps.particleCount == count, "Live particles");
        Note(count);
        Note(count == 0 ? 0 : pool[0].remainingLifetime);
        Note(count == 0 ? 0 : pool[0].position.z);
    }
    void Advance(ParticleSystem ps, float dt, bool restart = false)
    {
        ps.Simulate(dt, false, restart, false);
        Record(ps);
    }
    void Clear(ParticleSystem ps) => ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
    void Sweep(bool loop, float delay, bool enable)
    {
        var p = Make(loop, delay, enable);
        p.Play(false); Record(p);
        Advance(p, .125f); p.Play(false); Record(p);
        p.Emit(2); Record(p); Advance(p,.375f);
        p.Stop(false, ParticleSystemStopBehavior.StopEmitting); Record(p);
        Advance(p,.125f); p.Play(false); Record(p); Advance(p,.375f);
        Clear(p); Record(p); p.Emit(1); Record(p);
        Advance(p, .375f); Advance(p, .875f);
        Clear(p); Record(p);
        p.Play(false); Record(p);
        Advance(p, .5f); p.Play(false); Record(p);
        Advance(p, .25f); p.Play(false); Record(p);
        p.Pause(false); Record(p); p.Stop(false); Record(p);
        p.Clear(false); Record(p);
        End();
    }
    void Start()
    {
        Sweep(true, 0, true); Sweep(true, .25f, true);
        Sweep(false, 0, true); Sweep(false, .25f, true);
        Sweep(true, 0, false); Sweep(true, .25f, false);
        Sweep(false, 0, false); Sweep(false, .25f, false);
        foreach (bool loop in new[] {true,false})
        {
            foreach (float delay in new[] {0, .25f})
            {
                var ps = Make(loop, delay, true);
                ps.Emit(2); Record(ps); Advance(ps, .125f);
                Advance(ps, .375f); Advance(ps, .25f);
                Clear(ps); Record(ps);
                ps.time = .375f; Record(ps);
                ps.time = 1.375f; Record(ps);
                ps.time = .5f; Record(ps);
                Advance(ps, .125f);
                ps.Play(false); Record(ps);
                Advance(ps, .125f);
                End();
            }
        }
        foreach (float step in new[] { .125f, .25f, .5f })
        {
            var ps = Make(false, 0, true);
            ps.Play(false); Record(ps);
            for (int i = 0; i < 5; i++) Advance(ps, step);
            End();
        }
        complete = true;
    }
}
