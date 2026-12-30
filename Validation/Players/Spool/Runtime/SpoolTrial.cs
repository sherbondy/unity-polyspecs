using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SpoolTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[4096];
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

    // Exercise older public entry points as well as today's readers.
    // Unity supplies the conversion rules in the installed player.
#pragma warning disable CS0618
    public LineRenderer path;
    public ParticleSystem source;
    void Ink(Color c) {
        Note(c.r); Note(c.g); Note(c.b); Note(c.a);
    }
    void State()
    {
        Note(source.loop); Note(source.playOnAwake); Note(source.duration);
        Note(source.playbackSpeed); Note(source.enableEmission);
        Note(source.emissionRate); Note(source.startDelay); Note(source.startLifetime);
        Note(source.startSpeed); Note(source.startSize);
        Note(source.startRotation); Note(source.startRotation3D); Note(source.gravityModifier);
        Note(source.maxParticles); Note((int)source.scalingMode); Note((int)source.simulationSpace);
        Ink(source.startColor);
        var main = source.main;
        Note(main.startDelayMultiplier); Note(main.startSpeedMultiplier);
        Note(main.startLifetimeMultiplier); Note(main.startSizeMultiplier);
        Note(main.startRotationMultiplier); Note(main.startRotationXMultiplier);
        Note(main.startRotationYMultiplier); Note(main.startRotationZMultiplier);
        Ink(main.startColor.color);
    }
    void Start()
    {
        source.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        State();
        source.loop = false;
        source.playOnAwake = false;
        source.playbackSpeed = .625f;
        source.enableEmission = true;
        source.emissionRate = 2.5f;
        source.startDelay = .375f;
        source.startLifetime = 1.25f;
        source.startSpeed = 4;
        source.startSize = .75f;
        source.startRotation = .25f;
        source.gravityModifier = -.5f;
        source.maxParticles = 24;
        source.scalingMode = ParticleSystemScalingMode.Hierarchy;
        source.simulationSpace = ParticleSystemSimulationSpace.World;
        source.startColor = new Color(.25f, .5f, .875f, .75f);
        State();
        Check(source.main.maxParticles == 24 && source.emission.rateOverTime.constant == 2.5f, "Set fields");
        End();
        var spark = new ParticleSystem.Particle();
        spark.lifetime = .75f;
        spark.startLifetime = 1;
        spark.size = .375f;
        spark.color = new Color32(17, 33, 54, 199);
        Note(spark.remainingLifetime); Note(spark.startSize3D); Ink(spark.startColor);
        spark.startSize3D = new Vector3(.125f, .25f, .375f);
        spark.remainingLifetime -= .25f;
        spark.startColor = new Color32(171, 77, 201, 188);
        Note(spark.lifetime); Note(spark.size); Ink(spark.color);
        End();
        var shape = source.shape;
        var sheet = source.textureSheetAnimation;
        var em = source.emission;
        shape.box = new Vector3(1, 2, 3);
        shape.randomDirection = true;
        Note(shape.scale); Note(shape.randomDirectionAmount);
        shape.scale = new Vector3(3, 1, 2);
        foreach (float amount in new[] { 0, .125f, .5f, .875f, 1 })
        {
            shape.randomDirectionAmount = amount;
            Note(shape.box); Note(shape.randomDirection);
        }
        foreach (bool random in new[] { false, true })
        {
            sheet.useRandomRow = random;
            Note((int)sheet.rowMode); Note(sheet.useRandomRow);
            em.rate = new ParticleSystem.MinMaxCurve(2, 6);
            em.rateMultiplier = random ? .5f : 3;
            Note(em.rateMultiplier); Note(em.rate.constantMin); Note(em.rate.constantMax);
            Note((int)em.rateOverTime.mode);
        }
        End();
        var main = source.main;
        main.startColor = new ParticleSystem.MinMaxGradient(Color.cyan, Color.yellow);
        main.startRotation3D = true;
        source.startRotation3D = new Vector3(.25f, .75f, .5f);
        State();
        End();
        path.SetWidth(.5f, .125f);
        path.SetVertexCount(3);
        path.SetColors(Color.red, Color.blue);
        Note(path.positionCount); Note(path.numPositions);
        Note(path.startWidth); Note(path.endWidth);
        Ink(path.startColor); Ink(path.endColor);
        path.numPositions = 4;
        Note(path.positionCount);
        Check(path.positionCount == 4, "Line length");
        End();
        var rise = AnimationCurve.Linear(0, .25f, 1, .75f);
        main.startSize = new ParticleSystem.MinMaxCurve(2, rise);
        main.startSpeed = new ParticleSystem.MinMaxCurve(.25f, 1);
        source.startSpeed = 2;
        source.startSize = .5f;
        Note((int)main.startSize.mode);
        Note((int)main.startSpeed.mode);
        Note(main.startSize.Evaluate(.5f));
        Note(main.startSpeed.constantMin); Note(main.startSpeed.constantMax);
        State();
        End();
        source.maxParticles = 32;
        source.enableEmission = false;
        source.startColor = Color.red;
        source.simulationSpace = ParticleSystemSimulationSpace.Local;
        source.scalingMode = ParticleSystemScalingMode.Shape;
        State();
        End();
        complete = true;
    }
#pragma warning restore CS0618
}
