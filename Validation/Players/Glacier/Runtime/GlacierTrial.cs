using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GlacierTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[192];
    public float[] samples = new float[3600];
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
    int Budget()
    {
        switch (pass)
        {
            case 4: return 1;
            case 5: return 4;
            case 6: return 16;
            case 7: return 128;
            case 10: return 16384;
            default: return 4096;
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
        c.quality = pass == 8 ? ParticleSystemCollisionQuality.Medium : ParticleSystemCollisionQuality.Low;
        c.bounce = 1;
        c.dampen = 0;
        c.enableDynamicColliders = pass == 1;
        c.voxelSize = pass == 3 ? 4f : .5f;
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
            int impacts = 0, even = 0;
            for (int j = 0; j < n; ++j)
                if (points[j].velocity.y > 0) { impacts++; if ((j & 1) == 0) even++; }
            Check(n == points.Length, "Wrong number of active particles");
            Note(pass); Note(QualitySettings.particleRaycastBudget); Note((int)system.collision.quality);
            Note(frame); Note(n); Note(impacts); Note(even);
            Note(points[0].position); Note(points[0].velocity.y);
            Note(points[n-1].position); Note(points[n-1].velocity.y);
            End();
            if (frame >= 16)
            {
                system.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
                frame = 0;
                pass++;
                if (pass == 12)
                {
                    QualitySettings.particleRaycastBudget = original;
                    complete = true;
                }
                return;
            }
        }
        if (frame == 1 && (pass == 8 || pass == 9))
        {
            var c = system.collision;
            c.quality = pass == 8 ? ParticleSystemCollisionQuality.Low : ParticleSystemCollisionQuality.Medium;
        }
        float pitch = pass == 2 ? .005f : 1f;
        for (int j = 0; j < points.Length; ++j)
        {
            float y = pass == 11 ? .18f + (j % 4) * .2f : .18f;
            points[j] = new PS.Particle {
                position = new Vector3(.3f + j % 16 * pitch, y, .3f + j / 16 * pitch),
                velocity = Vector3.down * 6, startSize = .1f,
                startLifetime = 3, remainingLifetime = 3, randomSeed = (uint)(j + 1),
                startColor = Color.white };
        }
        if (pass != 11 || frame % 4 == 0) system.SetParticles(points);
        ++frame;
    }
}
