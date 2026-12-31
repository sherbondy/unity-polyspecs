using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CalderaTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[96];
    public float[] samples = new float[1800];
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


    readonly PS.Particle[] points = new PS.Particle[64];
    int frame, pass;
    PS system;
    int original;
    int Budget()
    {
        switch ((pass / 3) % 4)
        {
            case 0: return 4096;
            case 1: return 0;
            case 2: return 8;
            default: return 64;
        }
    }

    void Start()
    {
        original = QualitySettings.particleRaycastBudget;
        var floor = new GameObject("Floor").AddComponent<BoxCollider>();
        floor.center = Vector3.down * .5f;
        floor.size = new Vector3(80, 1, 80);
        Physics.SyncTransforms();
        Check(Physics.Raycast(new Vector3(1, .5f, 1), Vector3.down, 1), "Floor is missing");
    }

    void BeginPass()
    {
        QualitySettings.particleRaycastBudget = Budget();
        system = pass == 0 ? source : new GameObject("Snow").AddComponent<PS>();
        system.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        system.randomSeed = 42;
        var main = system.main;
        main.loop = false;
        main.maxParticles = points.Length;
        main.cullingMode = ParticleSystemCullingMode.AlwaysSimulate;
        main.simulationSpace = ParticleSystemSimulationSpace.World;
        main.gravityModifier = 0;
        var e = system.emission;
        e.enabled = false;
        var s = system.shape;
        s.enabled = false;
        var c = system.collision;
        c.enabled = true;
        c.type = ParticleSystemCollisionType.World;
        c.quality = (ParticleSystemCollisionQuality)(2 - pass % 3);
        c.bounce = 1;
        c.dampen = 0;
        c.enableDynamicColliders = false;
        c.voxelSize = .5f;
        c.radiusScale = 1;
        c.lifetimeLoss = 0;
        system.Play(false);
    }

    void Update()
    {
        if (complete) return;
        if (frame == 0) BeginPass();
        else
        {
            int n = system.GetParticles(points);
            int impacts = 0;
            for (int j = 0; j < n; ++j)
                if (points[j].velocity.y > 0) impacts++;
            Check(n == points.Length, "Wrong number of active particles");
            Note(QualitySettings.particleRaycastBudget); Note((int)system.collision.quality); Note(frame); Note(n); Note(impacts);
            Note(points[0].position); Note(points[0].velocity.y);
            Note(points[n-1].position); Note(points[n-1].velocity.y);
            End();
            if (frame >= 4)
            {
                system.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
                frame = 0;
                pass++;
                if (pass == 24)
                {
                    QualitySettings.particleRaycastBudget = original;
                    complete = true;
                }
                return;
            }
        }
        float pitch = pass >= 12 ? .005f : 1f;
        for (int j = 0; j < points.Length; ++j)
        {
            points[j] = new PS.Particle {
                position = new Vector3(.3f + j % 16 * pitch, .18f, .3f + j / 16 * pitch),
                velocity = Vector3.down * 6, startSize = .1f,
                startLifetime = 3, remainingLifetime = 3, randomSeed = (uint)(j + 1),
                startColor = Color.white };
        }
        system.SetParticles(points);
        ++frame;
    }
}
