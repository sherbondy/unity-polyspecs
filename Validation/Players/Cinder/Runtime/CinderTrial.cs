using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CinderTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[4096];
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
    void Start()
    {
        var ps = Make(false, 0, true);
        Record(ps); Advance(ps, .125f); ps.Play(); Record(ps); ps.Pause(); Record(ps);
        ps.Clear(); Record(ps); Advance(ps, .125f); Clear(ps); Record(ps);
        End();
        ps.Emit(1); Record(ps); Advance(ps, .125f); ps.Emit(1); Record(ps);
        Advance(ps, .25f); ps.Play(); Record(ps); Advance(ps, .25f);
        Clear(ps); Record(ps);
        End();

        ps = Make(true, .25f, true);
        ps.Play(); Record(ps);
        for (int i = 0; i < 10; ++i) Advance(ps, .125f);
        End();
        ps.Stop(false, ParticleSystemStopBehavior.StopEmitting); Record(ps);
        for (int i = 0; i < 7; ++i) Advance(ps, .25f);
        End();
        ps = Make(false, 0, true);
        Advance(ps, 0, true);
        for (int i = 0; i < 9; ++i) Advance(ps, .25f);
        End();
        Advance(ps, .125f, true);
        Advance(ps, .8125f);
        ps.Clear(false); Record(ps);
        ps.Emit(2); Record(ps); Advance(ps, 1.5f); Record(ps);
        End();

        ps = Make(true, 0, false);
        ps.time = .375f; Record(ps); ps.Emit(2); Record(ps);
        Advance(ps, .375f); ps.time = 1.375f; Record(ps);
        Advance(ps, .125f); ps.time = 0; Record(ps);
        ps.Stop(false); Record(ps);
        End();
        ps = Make(false, .25f, false);
        ps.Emit(1); Record(ps); Advance(ps, 0); Advance(ps, .25f); Advance(ps, 0);
        Advance(ps, .5625f);
        var saved = ps.GetPlaybackState();
        Advance(ps, .375f); ps.SetPlaybackState(saved); Record(ps);
        End();
        ps = Make(true, 0, false);
        ps.Emit(2); Record(ps);
        for (int i = 0; i < 7; ++i) Advance(ps, .25f);
        End();
        ps = Make(false, 0, false);
        Advance(ps, .375f, true); ps.Clear(); Record(ps);
        Advance(ps, .375f); Advance(ps, .125f);
        Advance(ps, 0, true); Record(ps);
        complete = true;
        End();
    }
}
