using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DownpourTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[48];
    public float[] samples = new float[1200];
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
        c.enableDynamicColliders = second;
        c.voxelSize = .5f;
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
        float y = .18f;
        float z = second ? 1.3f : .3f;
        float pitch = 1f, x = .3f;
        for (int j = 0; j < points.Length; ++j)
        {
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
            if (!floor)
                floor = new GameObject("Floor").AddComponent<BoxCollider>();
            floor.gameObject.SetActive(true);
            floor.enabled = true;
            floor.transform.position = Vector3.zero;
            floor.center = Vector3.down * .5f;
            floor.size = new Vector3(80, 1, 80);
            floor.isTrigger = false;
            floor.gameObject.layer = 0;
            Physics.SyncTransforms();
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
                if (pass == 12)
                {
                    QualitySettings.particleRaycastBudget = original;
                    complete = true;
                }
                return;
            }
        }
        QualitySettings.particleRaycastBudget = frame == 0 ? 128 : 0;
        if (frame == 1)
        {
            switch (pass)
            {
                case 0: floor.center = Vector3.down * 1.5f; break;
                case 1: floor.transform.position = Vector3.down; break;
                case 2: floor.size = new Vector3(1, .2f, 1); break;
                case 3: floor.enabled = false; break;
                case 4: floor.gameObject.SetActive(false); break;
                case 5: floor.isTrigger = true; break;
                case 6: floor.gameObject.layer = 8; break;
                case 7: Destroy(floor.gameObject); break;
                default:
                    foreach (var target in new[]{left,right})
                    {
                        var c = target.collision;
                        switch (pass)
                        {
                            case 8: c.collidesWith = 0; break;
                            case 9: c.voxelSize = .125f; break;
                            case 10: c.enableDynamicColliders = !c.enableDynamicColliders; break;
                            case 11: target.Clear(false); break;
                        }
                    }
                    break;
            }
            Physics.SyncTransforms();
        }
        Seed(left, false);
        Seed(right, true);
        frame++;
    }
}
