using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GeyserTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[72];
    public float[] samples = new float[1400];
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


    readonly PS.Particle[] points = new PS.Particle[32];
    int frame, pass;
    PS system;
    int original;
    int Budget() => 4096;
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
                if (pass == 18)
                {
                    QualitySettings.particleRaycastBudget = original;
                    complete = true;
                }
                return;
            }
        }
        int run = pass / 3;
        float pitch = 1;
        float delta = run == 0 ? .02f : 1f / 30;
        float velocity = run == 1 ? 10f : run == 2 ? .3f : 6f;
        float y = .05f + delta * velocity * .65f;
        for (int j = 0; j < points.Length; ++j)
        {
            points[j] = new PS.Particle {
                position = new Vector3(.3f + j % 16 * pitch, y, .3f + j / 16 * pitch),
                velocity = Vector3.down * velocity, startSize = .1f,
                startLifetime = 3, remainingLifetime = 3, randomSeed = (uint)(j + 1),
                startColor = Color.white };
        }
        if (run == 3 || run == 4)
        {
            if (frame == 0) system.SetParticles(points);
        }
        else system.SetParticles(points);
        if (run == 0 || run == 4 || run == 5)
            system.Simulate(delta, false, false, false);
        ++frame;
    }
}
