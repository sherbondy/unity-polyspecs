using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HalationTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[9216];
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

    public Camera eye;
    public ParticleSystem source;
    Mesh baked;
    readonly ParticleSystem.Particle[] dots = new ParticleSystem.Particle[3];

    void Settings(ParticleSystemRenderer renderer)
    {
        Note(renderer.minParticleSize); Note(renderer.maxParticleSize);
        Note(renderer.cameraVelocityScale); Note(renderer.allowRoll);
        Note(renderer.sortingFudge); Note(renderer.shadowBias);
        Note(renderer.enableGPUInstancing); Note(renderer.applyActiveColorSpace);
        Note((int)renderer.maskInteraction);
    }

    void Read(ParticleSystemRenderer renderer)
    {
        renderer.BakeMesh(baked, eye, ParticleSystemBakeMeshOptions.Default);
        var points = baked.vertices;
        var normals = baked.normals;
        Note(points.Length); Note(normals.Length);
        Check(points.Length == 12, "Three sprites");
        for (int i = 0; i < points.Length; i++)
        {
            Note(points[i]);
            Note(normals[i]);
        }
    }

    void Set(float width, float height, float angle)
    {
        for (int i = 0; i < dots.Length; i++)
        {
            dots[i] = new ParticleSystem.Particle {
                startLifetime = 1, remainingLifetime = 1, randomSeed = (uint)(i + 1),
                position = new Vector3(i - 1, .25f, (i - 1) * 4),
                velocity = new Vector3(1, .25f, -.75f),
                startSize3D = new Vector3(width, height, .5f),
                rotation = angle
            };
        }
        source.SetParticles(dots);
    }

    void Limits(ParticleSystemRenderer renderer)
    {
        foreach (bool orthographic in new[] { false, true })
        {
            eye.orthographic = orthographic;
            for (int i = 0; i < 4; i++)
            {
                renderer.minParticleSize = i == 1 || i == 3 ? .125f : 0;
                renderer.maxParticleSize = i <= 1 ? 1 : .1875f;
                Note(renderer.minParticleSize);
                Note(renderer.maxParticleSize);
                Read(renderer);
            }
        }
        renderer.minParticleSize = 0;
        renderer.maxParticleSize = 1;
    }

    void Start()
    {
        baked = new Mesh();
        source.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = source.main;
        main.startSize3D = true;
        var renderer = source.GetComponent<ParticleSystemRenderer>();
        Settings(renderer);
        var dynamicSource = new GameObject("Fire").AddComponent<ParticleSystem>();
        dynamicSource.Stop();
        Settings(dynamicSource.GetComponent<ParticleSystemRenderer>());
        End();
        eye.transform.SetPositionAndRotation(new Vector3(0, 0, -6), Quaternion.identity);
        eye.fieldOfView = 60;
        eye.orthographicSize = 4;
        eye.aspect = 1.5f;
        renderer.renderMode = ParticleSystemRenderMode.Billboard;
        Set(.75f, .75f, 0);
        Limits(renderer);
        End();
        Set(.5f, 1.5f, 0);
        Limits(renderer);
        Set(1.5f, .5f, 0);
        Limits(renderer);
        End();
        eye.transform.rotation = Quaternion.Euler(12, 24, 35);
        Set(.375f, .75f, 30);
        eye.orthographic = false;
        foreach (var space in new[] { ParticleSystemRenderSpace.View, ParticleSystemRenderSpace.Facing,
                 ParticleSystemRenderSpace.World, ParticleSystemRenderSpace.Local, ParticleSystemRenderSpace.Velocity })
        {
            renderer.alignment = space;
            renderer.allowRoll = true;
            Read(renderer);
            renderer.allowRoll = false;
            Read(renderer);
        }
        End();
        renderer.alignment = ParticleSystemRenderSpace.View;
        foreach (float roll in new float[] { -30, 0, 60, 120, 180 })
        {
            eye.transform.rotation = Quaternion.Euler(0, 0, roll);
            renderer.allowRoll = true;
            Read(renderer);
            renderer.allowRoll = false;
            Read(renderer);
        }
        End();
        eye.transform.rotation = Quaternion.identity;
        renderer.renderMode = ParticleSystemRenderMode.Stretch;
        renderer.lengthScale = 1.5f;
        renderer.velocityScale = .5f;
        renderer.allowRoll = true;
        renderer.cameraVelocityScale = 1;
        foreach (bool free in new[] { false, true })
        {
            renderer.freeformStretching = free;
            Limits(renderer);
        }
        End();
        renderer.cameraVelocityScale = 0;
        foreach (var mode in new[] { ParticleSystemRenderMode.HorizontalBillboard, ParticleSystemRenderMode.VerticalBillboard })
        {
            renderer.renderMode = mode;
            Limits(renderer);
        }
        End();
        foreach (float f in new[] { .75f, .125f, -1, 3 })
        {
            renderer.minParticleSize = f;
            renderer.maxParticleSize = f * .5f;
            renderer.cameraVelocityScale = f;
            renderer.sortingFudge = -f;
            renderer.shadowBias = f;
            renderer.allowRoll = f > .25f;
            renderer.applyActiveColorSpace = f > 0;
            renderer.enableGPUInstancing = f > .25f;
            renderer.maskInteraction = f > 0 ? SpriteMaskInteraction.VisibleInsideMask : SpriteMaskInteraction.None;
            Settings(renderer);
        }
        End();
        Destroy(baked);
        complete = true;
    }
}
