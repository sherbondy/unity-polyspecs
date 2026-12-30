using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PrimerTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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
    void Sweep(bool play, bool timed, float delay)
    {
        var ps = Make(true, delay, true);
        if(play)ps.Play(false);
        if(timed)ps.time=.375f;
        Record(ps);
        ps.Emit(1); Record(ps); Advance(ps,.125f);
        ps.Play(false); Record(ps); Advance(ps,.125f);
        Advance(ps,.25f); Advance(ps,.125f);
        Clear(ps); Record(ps); ps.Emit(1);
        Advance(ps,.25f);
        Clear(ps); Record(ps);
        ps.Play(false); Record(ps);
        Advance(ps,.125f); Clear(ps);
        Advance(ps,.25f); Record(ps); End();
    }
    void Start()
    {
        foreach(float delay in new[]{.25f,0f})
            foreach(bool play in new[]{false,true})
                foreach(bool timed in new[]{false,true})
                    Sweep(play,timed,delay);
        complete=true;
    }
}
