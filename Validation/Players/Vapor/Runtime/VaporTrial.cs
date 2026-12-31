using System;
using UnityEngine;
using System.Collections.Generic;
using PS = UnityEngine.ParticleSystem;

#pragma warning disable 0618, 0612

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class VaporTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[1500];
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

    void Note(Color32 value)
    {
        Note(value.r); Note(value.g); Note(value.b); Note(value.a);
    }

    void Record(PS.MinMaxCurve v)
    {
        Note((int)v.mode); Note(v.constantMin); Note(v.constantMax); Note(v.curveMultiplier);
    }

    void Read(ParticleSystemRenderer renderer)
    {
        var channels = new List<ParticleSystemVertexStream>();
        renderer.GetActiveVertexStreams(channels);
        Check(channels.Count == renderer.activeVertexStreamsCount, "Stream count");
        Note(channels.Count);
        foreach (var channel in channels) Note((int)channel);
        var all = ParticleSystemVertexStreams.All;
        Note((int)renderer.GetEnabledVertexStreams(all));
        Note(renderer.AreVertexStreamsEnabled(all));
        Note(renderer.AreVertexStreamsEnabled(ParticleSystemVertexStreams.Lifetime));
        Note(renderer.AreVertexStreamsEnabled(ParticleSystemVertexStreams.Random));
    }

    void Snapshot()
    {
        var buffer = new PS.Particle[32];
        int got = source.GetParticles(buffer);
        Check(got == source.particleCount, "All particles fit the buffer");
        Note(got); Note(source.isPlaying); Note(source.isEmitting); Note(source.isStopped);
        Note(source.isPaused); Note(source.IsAlive(false));
        Note(source.has3DParticleRotations); Note(source.hasNonUniformParticleSizes);
        for (int i = 0; i < got; ++i)
        {
            var p = buffer[i];
            Note(p.position); Note(p.velocity); Note(p.size); Note(p.startSize3D);
            Note(p.color); Note(p.lifetime); Note(p.startLifetime);
            Note(p.rotation3D); Note(p.angularVelocity3D);
            Note(p.randomSeed >> 16); Note(p.randomSeed & 65535u);
        }
        End();
    }

    void Start()
    {
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        PS.SetMaximumPreMappedBufferCounts(1, 2);
        var main = source.main;
        var shape = source.shape;
        var emission = source.emission;
        var renderer = source.GetComponent<ParticleSystemRenderer>();
        Note(source.duration); Note(source.loop); Note(source.playOnAwake);
        Note(source.maxParticles); Note((int)source.simulationSpace); Note((int)source.scalingMode);
        Note(source.playbackSpeed); Note(source.startSpeed); Note(source.startSize);
        Note(source.startRotation); Note(source.startLifetime); Note(source.startDelay);
        Note(source.gravityModifier); Note(source.enableEmission);
        Note((Color32)source.startColor); Note(source.startRotation3D); Note(source.emissionRate);
        Check(main.duration == source.duration, "Duration alias");
        End();

        source.loop = false;
        source.playOnAwake = false;
        source.maxParticles = 24;
        source.simulationSpace = ParticleSystemSimulationSpace.World;
        source.scalingMode = ParticleSystemScalingMode.Hierarchy;
        source.playbackSpeed = .5f;
        source.startSpeed = 1.25f;
        source.startSize = .75f;
        main.startRotation3D = true;
        source.startRotation3D = new Vector3(.3f, .6f, .9f);
        main.startLifetime = new PS.MinMaxCurve(1f, 3f);
        source.startLifetime = 4;
        source.startDelay = .25f;
        source.gravityModifier = 2;
        source.enableEmission = false;
        main.startColor = new PS.MinMaxGradient(Color.red, Color.green);
        Note((Color32)source.startColor);
        source.startColor = Color.yellow;
        emission.rateOverTime = new PS.MinMaxCurve(10, 25);
        source.emissionRate = 30;
        Note(main.loop); Note(main.playOnAwake); Note(main.maxParticles);
        Note((int)main.simulationSpace); Note((int)main.scalingMode); Note(main.simulationSpeed);
        Record(main.startSpeed); Record(main.startSize); Record(main.startLifetime);
        Note(main.startRotation3D); Note(source.startRotation3D); Note(source.startRotation);
        Record(main.startDelay); Record(main.gravityModifier); Note(emission.enabled);
        Note((Color32)source.startColor); Note((int)main.startColor.mode);
        Record(emission.rateOverTime); Note(source.emissionRate);
        Check(!main.loop && !emission.enabled && main.maxParticles == 24, "Main module writes");
        End();

        emission.rate = new PS.MinMaxCurve(3, 5);
        emission.rateMultiplier = 8;
        emission.type = ParticleSystemEmissionType.Distance;
        Note((int)emission.type);
        Record(emission.rate); Record(emission.rateOverTime); Record(emission.rateOverDistance);
        Note(emission.rateMultiplier);
        main.randomizeRotationDirection = .35f;
        Note(main.flipRotation);
        var sheet = source.textureSheetAnimation;
        sheet.flipU = .2f; sheet.flipV = .8f;
        sheet.useRandomRow = false;
        Note(sheet.flipU); Note(sheet.flipV); Note(sheet.useRandomRow); Note((int)sheet.rowMode);
        shape.box = new Vector3(1, 2, 4);
        Note(shape.box); Note(shape.scale);
        foreach (float amount in new[] { .1f, .4999f, .5f, .501f, 1f })
        {
            shape.randomDirectionAmount = amount; Note(shape.randomDirection);
        }
        shape.randomDirection = false; Note(shape.randomDirectionAmount);
        shape.randomDirection = true; Note(shape.randomDirectionAmount);
        Note(source.collision.maxPlaneCount); Note(source.trigger.maxColliderCount);
        bool obsolete = false;
        try { var unused = source.subEmitters.birth0; }
        catch (NotImplementedException) { obsolete = true; }
        Check(obsolete, "Retired property reports its original exception");
        End();

        Read(renderer);
        renderer.EnableVertexStreams(ParticleSystemVertexStreams.All);
        Read(renderer);
        renderer.DisableVertexStreams(ParticleSystemVertexStreams.All);
        Read(renderer);
        renderer.SetActiveVertexStreams(new List<ParticleSystemVertexStream> {
            ParticleSystemVertexStream.Position, ParticleSystemVertexStream.UV2, ParticleSystemVertexStream.AgePercent
        });
        renderer.EnableVertexStreams(ParticleSystemVertexStreams.Lifetime | ParticleSystemVertexStreams.UV2BlendAndFrame);
        Read(renderer);
        renderer.SetActiveVertexStreams(new List<ParticleSystemVertexStream> {
            ParticleSystemVertexStream.Position, ParticleSystemVertexStream.Normal,
            ParticleSystemVertexStream.Color, ParticleSystemVertexStream.UV
        });
        End();

        source.startDelay = 0; source.gravityModifier = 0;
        source.playbackSpeed = 1; source.simulationSpace = ParticleSystemSimulationSpace.Local;
        main.startRotation3D = false; source.startRotation = .5f;
        main.flipRotation = 0; shape.enabled = false;
        source.randomSeed = 654;
        Snapshot();
        source.Emit(new Vector3(1, 2, 3), new Vector3(1, 3, 7), .7f, 3f, new Color32(255, 32, 144, 60));
        Snapshot();
        var particle = new PS.Particle {
            position = new Vector3(2, 3, 5), velocity = new Vector3(2, 1, -1),
            startLifetime = 6, remainingLifetime = 3.25f,
            startSize3D = new Vector3(.5f, 1, 1.25f), color = new Color32(8, 16, 24, 32),
            rotation3D = new Vector3(30, 40, 45), angularVelocity3D = new Vector3(60, 0, 120),
            randomValue = -2.25f
        };
        Note(particle.randomValue);
        Check(particle.randomSeed == 0xc0100000u, "Random value keeps the IEEE 754 bit pattern");
        source.Emit(particle); Snapshot();
        particle.lifetime = 0; particle.randomSeed = 9;
        source.Emit(particle); Snapshot();
        source.Simulate(.1f, false, false, false); Snapshot();
        particle.lifetime = 1; particle.randomSeed = 10;
        source.Emit(particle); Snapshot();
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var emit = new PS.EmitParams { particle = particle };
        source.Emit(emit, 1); Snapshot();
        var mirrored = emit.particle;
        Note(mirrored.remainingLifetime); Note(mirrored.startLifetime); Note(mirrored.randomSeed);
        Note(mirrored.startSize3D);
        var next = new PS.Particle { size = .2f, lifetime = 2, color = new Color32(30, 19, 255, 90) };
        Note(next.startSize3D); Note(next.remainingLifetime); Note(next.startColor);
        End();
        PS.ResetPreMappedBufferMemory();
        complete = true;
    }
}
