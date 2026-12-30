using System;
using UnityEngine;
using Unity.Collections;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FireworkTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[5800];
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

    readonly ParticleSystem.Particle[] staging = new ParticleSystem.Particle[32];

    void Rgba(Color32 color)
    {
        Note(color.r); Note(color.g); Note(color.b); Note(color.a);
    }

    void Record(ParticleSystem ps)
    {
        Note(ps.isPlaying); Note(ps.isEmitting); Note(ps.isStopped); Note(ps.isPaused);
        Note(ps.has3DParticleRotations); Note(ps.hasNonUniformParticleSizes);
        Note(ps.time); Note(ps.totalTime);
        int n = ps.GetParticles(staging);
        Check(n == ps.particleCount, "Live particles");
        Note(n);
        for (int i = 0; i < n; i++)
        {
            var spark = staging[i];
            Note(spark.randomSeed); Note(spark.position);
            Note(spark.velocity); Note(spark.animatedVelocity); Note(spark.totalVelocity);
            Note(spark.startLifetime); Note(spark.remainingLifetime);
            Note(spark.startSize); Note(spark.startSize3D);
            Note(spark.GetCurrentSize(ps)); Note(spark.GetCurrentSize3D(ps));
            Rgba(spark.startColor); Rgba(spark.GetCurrentColor(ps));
            Note(spark.axisOfRotation); Note(spark.rotation); Note(spark.rotation3D);
            Note(spark.angularVelocity); Note(spark.angularVelocity3D);
        }
    }

    ParticleSystem Make(bool ribbons)
    {
        var ps = new GameObject(ribbons ? "Ribbons" : "Sparks").AddComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed = false;
        ps.randomSeed = 123;
        var main = ps.main;
        main.playOnAwake = false;
        main.maxParticles = staging.Length;
        main.startSize3D = ribbons;
        main.startRotation3D = ribbons;
        main.startSpeed = 2;
        main.startLifetime = 1.5f;
        main.startColor = (Color)new Color32(24, 127, 210, 255);
        var shape = ps.shape;
        shape.enabled = false;
        var emit = ps.emission;
        emit.enabled = false;
        var light = ps.colorOverLifetime;
        var g = new Gradient();
        g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.yellow, 1) },
                  new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
        light.enabled = true;
        light.color = g;
        var size = ps.sizeOverLifetime;
        size.enabled = true;
        size.size = new ParticleSystem.MinMaxCurve(1.5f, AnimationCurve.Linear(0, 1, 1, 0));
        var spin = ps.rotationOverLifetime;
        spin.enabled = true;
        spin.z = 2;
        var velocity = ps.velocityOverLifetime;
        velocity.enabled = true;
        velocity.x = ribbons ? -.25f : .25f;
        velocity.y = .125f;
        velocity.z = 0;
        var force = ps.forceOverLifetime;
        force.enabled = true;
        force.y = -4;
        for (int i = 0; i < 6; i++)
        {
            var one = new ParticleSystem.EmitParams {
                position = new Vector3(i * .125f, -1, 0),
                velocity = new Vector3(i * .5f - 1, 2, i * .125f),
                randomSeed = (uint)(100 + i),
                startLifetime = 1 + i * .125f,
                startColor = new Color32(200, (byte)(100 + i), 255, 255),
                axisOfRotation = Vector3.forward
            };
            if (ribbons)
            {
                one.startSize3D = new Vector3(.0625f, .25f, .125f);
                one.rotation3D = new Vector3(i * 5, i * 10, i * 15);
                one.angularVelocity3D = new Vector3(-30, 45, 90);
            }
            else
            {
                one.startSize = .125f;
                one.rotation = 15 * i;
                one.angularVelocity = 180;
            }
            if (i == 5)
            {
                one.ResetStartColor();
                one.ResetStartLifetime();
                one.ResetAngularVelocity();
            }
            ps.Emit(one, 1);
        }
        Check(ps.particleCount == 6, "Burst size");
        return ps;
    }

    void Start()
    {
        var sparks = Make(false);
        var ribbons = Make(true);
        var effects = new[] { sparks, ribbons };
        foreach (var effect in effects) Record(effect);
        End();
        foreach (float dt in new[] { .125f, .375f, .375f })
        {
            foreach (var effect in effects)
            {
                effect.Simulate(dt, false, false, false);
                Record(effect);
            }
            End();
        }
        foreach (var effect in effects)
        {
            int n = effect.GetParticles(staging);
            var buffer = new NativeArray<ParticleSystem.Particle>(n, Allocator.Temp);
            try
            {
                Check(n == effect.GetParticles(buffer), "Read back pool");
                var first = buffer[0];
                first.remainingLifetime = -1;
                buffer[0] = first;
                var second = buffer[1];
                second.position += Vector3.right;
                second.velocity = Vector3.up;
                second.startColor = Color.magenta;
                buffer[1] = second;
                effect.SetParticles(buffer);
                Record(effect);
            }
            finally { buffer.Dispose(); }
        }
        End();
        foreach (var effect in effects)
        {
            int n = effect.GetParticles(staging, 3, 1);
            Check(n == 3, "Read portion");
            effect.Clear(false);
            effect.SetParticles(staging, n);
            Record(effect);
        }
        End();
        foreach (var effect in effects)
        {
            effect.Simulate(.25f, false, false, false);
            Record(effect);
        }
        End();
        foreach (var effect in effects)
        {
            effect.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            Record(effect);
            Check(!effect.IsAlive(false), "Clear pool");
        }
        End();
        complete = true;
    }
}
