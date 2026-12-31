using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;
#pragma warning disable 0618, 0612

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SleetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[510];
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


    readonly PS.Particle[] input = new PS.Particle[1024];
    readonly PS.Particle[] output = new PS.Particle[1024];

    void Drop(PS ps, int side, float pitch, float height, bool interior)
    {
        int n = side * side;
        var contacts = ps.collision;
        contacts.enableInteriorCollisions = interior;
        for (int i = 0; i < n; i++)
            input[i] = new PS.Particle {
                startLifetime = 3, remainingLifetime = 3, randomSeed = (uint)(i + 1),
                startSize = .1f, startColor = Color.white, velocity = Vector3.down * 10,
                position = new Vector3(.3f + i % side * pitch, height, .3f + i / side * pitch)
            };
        ps.SetParticles(input, n);
        ps.Simulate(.02f, false, false, false);
        int count = ps.GetParticles(output);
        Check(count == n, "Lost a particle on a flat platform");
        int reflected = 0, descending = 0;
        for (int i = 0; i < count; i++)
        {
            if (output[i].velocity.y > 0) reflected++;
            if (output[i].velocity.y < 0) descending++;
        }
        Check(reflected + descending == count, "Stationary particle after elastic contact");
        Note(count); Note((int)contacts.quality);
        Note(contacts.voxelSize); Note(contacts.enableInteriorCollisions);
        Note(reflected); Note(descending);
        Note(output[0].position); Note(output[0].velocity);
        Note(output[n - 1].position); Note(output[n - 1].velocity);
        End();
    }

    void Start()
    {
        var floor = new GameObject("Static platform").AddComponent<BoxCollider>();
        floor.center = Vector3.down * .5f;
        floor.size = new Vector3(80, 1, 80);
        Physics.SyncTransforms();
        Check(Physics.Raycast(new Vector3(1, .5f, 1), Vector3.down, 1), "Missing surface");
        for (int q = 0; q <= 2; q++)
        {
            var ps = q == 0 ? source : new GameObject("Emitter").AddComponent<ParticleSystem>();
            ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            ps.randomSeed = 7635;
            var main = ps.main;
            main.loop = false;
            main.maxParticles = input.Length;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startSpeed = 0;
            main.gravityModifier = 0;
            main.startLifetime = 3;
            var emission = ps.emission;
            var shape = ps.shape;
            emission.enabled = false;
            shape.enabled = false;
            var c = ps.collision;
            c.enabled = true;
            c.type = ParticleSystemCollisionType.World;
            c.quality = (ParticleSystemCollisionQuality)q;
            c.bounce = 1;
            c.dampen = 0;
            c.enableDynamicColliders = false;
            c.voxelSize = .5f;
            c.radiusScale = 1;
            c.lifetimeLoss = 0;
            ps.Play(false);
            Drop(ps, 32, 1, .175f, false);
            Drop(ps, 32, 1, .175f, false);
            Drop(ps, 32, .005f, .175f, false);
            Drop(ps, 32, .005f, .175f, false);
            if (q == 0)
            {
                Drop(ps, 2, 1, .03125f, false);
                Drop(ps, 2, 1, .03125f, true);
            }
            ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        }
        complete = true;
    }
}
