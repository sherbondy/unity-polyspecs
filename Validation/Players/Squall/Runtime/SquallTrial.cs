using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SquallTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[64];
    public float[] samples = new float[1280];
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


    readonly PS.Particle[] points = new PS.Particle[16];
    int frame, pass;
    PS left, right;
    int original;
    BoxCollider floor;

    void Start()
    {
        original = QualitySettings.particleRaycastBudget;
        floor = new GameObject("Floor").AddComponent<BoxCollider>();
        floor.center = Vector3.down * .5f;
        floor.size = new Vector3(80, 1, 80);
        Physics.SyncTransforms();
        Check(Physics.Raycast(new Vector3(1, .5f, 1), Vector3.down, 1), "Floor is missing");
    }

    PS Open(bool second)
    {
        PS system = !second && pass == 0 ? source : new GameObject(second ? "Right" : "Left").AddComponent<PS>();
        system.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        system.randomSeed = second ? 41u : 42u;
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
        c.quality = ParticleSystemCollisionQuality.Medium;
        c.bounce = 1;
        c.dampen = 0;
        c.enableDynamicColliders = false;
        c.voxelSize = second ? 1f : .5f;
        c.radiusScale = 1;
        c.lifetimeLoss = 0;
        system.Play(false);
        return system;
    }

    void Record(PS system)
    {
        int n = system.GetParticles(points);
        Check(n == points.Length, "Wrong number of active particles");
        int hits = 0, order = 0;
        for (int j = 0; j < n; ++j)
            if (points[j].velocity.y > 0) { hits++; order |= 1 << j; }
        Note((int)system.collision.quality); Note(hits); Note(order);
        Note(points[0].position.y); Note(points[0].velocity.y);
        Note(points[n-1].position.y); Note(points[n-1].velocity.y);
    }

    void Seed(PS system, bool second)
    {
        float z = second ? 1.3f : .3f;
        float pitch = 1f, x = .3f;
        float y = .18f;
        for (int j = 0; j < points.Length; ++j)
        {
            if (frame == 0 && pass < 6)
                y = .18f + (pass * points.Length + j) * .025f;
            else y = .18f;
            points[j] = new PS.Particle {
                position = new Vector3(x + j * pitch, y, z), velocity = Vector3.down * 6,
                startSize = .1f, startLifetime = 3, remainingLifetime = 3,
                randomSeed = (uint)(j + 1), startColor = Color.white };
        }
        system.SetParticles(points);
    }

    void Update()
    {
        if (complete) return;
        if (frame == 0)
        {
            left = Open(false);
            right = Open(true);
        }
        else
        {
            Note(pass); Note(frame); Note(QualitySettings.particleRaycastBudget);
            Record(left); Record(right); End();
            if (frame >= 4)
            {
                left.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
                right.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
                frame = 0;
                pass++;
                if (pass == 16)
                {
                    QualitySettings.particleRaycastBudget = original;
                    complete = true;
                }
                return;
            }
        }
        int[] budgets = { 1, 2, 4, 5, 6, 8, 10, 12, 14, 16 };
        QualitySettings.particleRaycastBudget = pass < 6 ?
            (frame == 0 ? 128 : 0) : budgets[pass - 6];
        Seed(left, false);
        Seed(right, true);
        frame++;
    }
}
