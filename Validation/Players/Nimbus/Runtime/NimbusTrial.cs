using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class NimbusTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[8192];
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
    ParticleSystemRenderer sprites;
    readonly ParticleSystem.Particle[] points = new ParticleSystem.Particle[1];
    Mesh baked;
    RenderTexture surface;
    int tick;

    void Start()
    {
        eye.enabled = false;
        surface = new RenderTexture(64, 32, 16);
        eye.targetTexture = surface;
        eye.aspect = 2;
        eye.transform.position = new Vector3(0, 0, -6);
        eye.fieldOfView = 60;
        sprites = source.GetComponent<ParticleSystemRenderer>();
        source.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        baked = new Mesh();
        points[0] = new ParticleSystem.Particle {
            position = new Vector3(.375f, .5f, .125f),
            velocity = new Vector3(1, .5f, .25f),
            startColor = new Color32(32, 128, 200, 254),
            startLifetime = 3, remainingLifetime = 2, startSize = .5f, randomSeed = 7
        };
        sprites.renderMode = ParticleSystemRenderMode.Stretch;
        sprites.lengthScale = 1.25f;
        sprites.velocityScale = .375f;
    }

    void Read()
    {
        sprites.BakeMesh(baked, eye, ParticleSystemBakeMeshOptions.Default);
        var cloud = baked.vertices;
        Check(cloud.Length == 4, "One billboard");
        foreach (var corner in cloud) Note(corner);
    }

    void LateUpdate()
    {
        if (complete) return;
        source.SetParticles(points);
        switch (tick)
        {
            case 1: eye.transform.position += new Vector3(.25f, 0, 0); break;
            case 2: eye.transform.position += new Vector3(0, 0, -.125f); break;
            case 3: eye.transform.position += new Vector3(.125f, .125f, 0); break;
        }
        eye.Render();
        if (tick++ < 5)
        {
            Note(eye.velocity);
            Note(eye.transform.position);
            foreach (bool free in new[] { false, true })
            {
                sprites.freeformStretching = free;
                foreach (float influence in new[] { 0, .25f, 1, -.5f })
                {
                    sprites.cameraVelocityScale = influence;
                    Read();
                }
            }
            End();
            return;
        }
        sprites.renderMode = ParticleSystemRenderMode.Billboard;
        sprites.cameraVelocityScale = 0;
        Note((int)QualitySettings.activeColorSpace);
        foreach (var color in new[] { new Color32(32, 64, 127, 239), new Color32(12, 72, 179, 40),
            new Color32(164, 197, 250, 35), new Color32(255, 0, 100, 255) })
        {
            points[0].startColor = color;
            source.SetParticles(points);
            foreach (bool convert in new[] { true, false })
            {
                sprites.applyActiveColorSpace = convert;
                Read();
                foreach (var value in baked.colors32)
                {
                    Note(value.r); Note(value.g); Note(value.b); Note(value.a);
                }
            }
        }
        End();
        eye.transform.position = new Vector3(0, 0, -4);
        foreach (var scale in new[] { .5f, 1, 2, 4 })
        {
            eye.aspect = scale;
            foreach (float size in new[] { 1f, 12f, .0625f })
            {
                points[0].startSize = size;
                source.SetParticles(points);
                sprites.minParticleSize = .125f;
                sprites.maxParticleSize = .375f;
                foreach (bool ortho in new[] { false, true })
                {
                    eye.orthographic = ortho;
                    eye.orthographicSize = 1.5f;
                    Read();
                }
            }
        }
        End();
        eye.targetTexture = null;
        surface.Release();
        Destroy(surface);
        Destroy(baked);
        complete = true;
    }
}
