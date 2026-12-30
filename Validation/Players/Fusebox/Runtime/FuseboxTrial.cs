using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FuseboxTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[2048];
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
        Note(ps.time); Note(ps.totalTime); Note(ps.IsAlive(false)); Note(ps.IsAlive(true));
        Note(ps.particleCount);
        Check(ps.particleCount == ps.GetParticles(pool), "Particle count");
    }
    void Sweep(bool link, bool children, bool emission)
    {
        var ps = Make(false, 0, true);
        var main = ps.main;
        main.duration = 1;
        main.startLifetime = .25f;
        var rate = ps.emission;
        rate.rateOverTime = emission ? 8 : 0;
        var fx = Make(false, 0, true);
        fx.transform.SetParent(ps.transform, false);
        var other = fx.main;
        other.duration = 1;
        other.startLifetime = 1;
        var flare = fx.emission;
        flare.rateOverTime = 0;
        flare.SetBursts(new[] { new ParticleSystem.Burst(0, 2) });
        if (link)
        {
            var links = ps.subEmitters;
            links.enabled = true;
            links.AddSubEmitter(fx,ParticleSystemSubEmitterType.Death,ParticleSystemSubEmitterProperties.InheritNothing);
        }
        ps.Emit(1); Record(ps); Record(fx);
        foreach (float t in new[] {.2f,.1f,.2f,1f})
        {
            ps.Simulate(t, children, false, false);
            Record(ps); Record(fx);
        }
        ps.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        Record(ps); Record(fx);
        fx.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        Record(ps); Record(fx);
        End();
    }
    void Start()
    {
        Sweep(true, true, false);
        Sweep(false, true, false);
        Sweep(true, false, false);
        Sweep(false, false, false);
        Sweep(true, true, true);
        Sweep(false, true, true);
        complete = true;
    }
}
