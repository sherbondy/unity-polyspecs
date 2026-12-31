using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CirrusTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[38];
    public float[] samples = new float[512];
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


    void Configure(PS ps, int scenario)
    {
        var m = ps.main;
        switch (scenario)
        {
            case 0: { m.loop = false; break; }
            case 1: { m.simulationSpace = ParticleSystemSimulationSpace.World; break; }
            case 2: { m.gravityModifier = 1; break; }
            case 3: { m.ringBufferMode = ParticleSystemRingBufferMode.LoopUntilReplaced; break; }
            case 4: { var x = ps.emission; x.rateOverDistance = 1; break; }
            case 5: { var x = ps.velocityOverLifetime; x.enabled = true; x.space = ParticleSystemSimulationSpace.World; break; }
            case 6: { var x = ps.velocityOverLifetime; x.enabled = true; x.orbitalX = 1; break; }
            case 7: { var x = ps.forceOverLifetime; x.enabled = true; x.randomized = true; break; }
            case 8: { var x = ps.shape; x.enabled = true; break; }
            case 9: { var x = ps.emission; x.enabled = true; break; }
            case 10: { var x = ps.velocityOverLifetime; x.enabled = true; break; }
            case 11: { var x = ps.limitVelocityOverLifetime; x.enabled = true; break; }
            case 12: { var x = ps.inheritVelocity; x.enabled = true; break; }
            case 13: { var x = ps.lifetimeByEmitterSpeed; x.enabled = true; break; }
            case 14: { var x = ps.forceOverLifetime; x.enabled = true; break; }
            case 15: { var x = ps.colorOverLifetime; x.enabled = true; break; }
            case 16: { var x = ps.colorBySpeed; x.enabled = true; break; }
            case 17: { var x = ps.sizeOverLifetime; x.enabled = true; break; }
            case 18: { var x = ps.sizeBySpeed; x.enabled = true; break; }
            case 19: { var x = ps.rotationOverLifetime; x.enabled = true; break; }
            case 20: { var x = ps.rotationBySpeed; x.enabled = true; break; }
            case 21: { var x = ps.externalForces; x.enabled = true; break; }
            case 22: { var x = ps.noise; x.enabled = true; break; }
            case 23: { var x = ps.collision; x.enabled = true; break; }
            case 24: { var x = ps.trigger; x.enabled = true; break; }
            case 25: { var x = ps.subEmitters; x.enabled = true; break; }
            case 26: { var x = ps.textureSheetAnimation; x.enabled = true; break; }
            case 27: { var x = ps.lights; x.enabled = true; break; }
            case 28: { var x = ps.trails; x.enabled = true; break; }
            case 29: { var x = ps.customData; x.enabled = true; break; }
            case 30: { ps.randomSeed = 42; break; }
            case 31: { ps.Emit(1); break; }
            case 32: { var x = ps.velocityOverLifetime; x.enabled = true; x.radial = 1; break; }
            case 33: { var x = ps.emission; x.rateOverDistance = 1; x.enabled = false; break; }
            case 34: { var x = ps.forceOverLifetime; x.enabled = true; x.x = 1; break; }
            case 35: { var x = ps.velocityOverLifetime; x.enabled = true; x.speedModifier = .75f; break; }
            case 36: { var x = ps.forceOverLifetime; x.enabled = true; x.space = ParticleSystemSimulationSpace.World; x.y = 1; break; }
            case 37: { var x = ps.shape; x.enabled = true; x.randomDirectionAmount = .5f; break; }
        }
    }

    void Start()
    {
        for (int i = 0; i < 38; ++i)
        {
            var ps = i == 0 ? source : new GameObject("Effect").AddComponent<PS>();
            ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            Note(ps.proceduralSimulationSupported);
            Configure(ps, i);
            Note(ps.proceduralSimulationSupported);
            ps.Play(false);
            Note(ps.proceduralSimulationSupported);
            var main = ps.main;
            main.startLifetime = 3.03f;
            Note(ps.proceduralSimulationSupported);
            ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            Note(ps.proceduralSimulationSupported);
            Check(ps.isStopped, "Emitter did not stop");
            ps.Play(false);
            Note(ps.proceduralSimulationSupported);
            ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            ps.gameObject.SetActive(false);
            if (ps != source) Destroy(ps.gameObject);
            End();
        }
        complete = true;
    }
}
