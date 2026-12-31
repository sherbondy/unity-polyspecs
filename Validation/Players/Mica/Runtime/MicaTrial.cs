using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;
using System.Collections.Generic;
using Option = UnityEngine.ParticleSystemBakeTextureOptions;
using Channel = UnityEngine.ParticleSystemVertexStream;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MicaTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[17];
    public float[] samples = new float[3200];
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


    Texture2D vertices, indices;
    ParticleSystemRenderer emitter;
    Camera viewpoint;

    void Image(Texture2D t)
    {
        Note(t != null);
        if (!t) return;
        Note(t.width); Note(t.height);
        Note((int)t.format); Note((int)t.graphicsFormat);
        Note((int)t.filterMode); Note((int)t.wrapMode);
        Note(t.mipmapCount); Note(t.isReadable);
    }

    void Capture(int particles, Option mode, int stride, int style, bool color)
    {
        var before = vertices;
        var index = indices;
        var paired = style >= 2;
        var count = style == 0 ? emitter.BakeTexture(ref vertices, mode) :
            style == 1 ? emitter.BakeTexture(ref vertices, viewpoint, mode) :
            style == 2 ? emitter.BakeTexture(ref vertices, ref indices, mode) :
                         emitter.BakeTexture(ref vertices, ref indices, viewpoint, mode);
        Check(count == particles * 6, "billboard index count");
        Note(count); Note(source.particleCount);
        Image(vertices);
        Note(vertices == before);
        if (paired)
        {
            Image(indices);
            Note(indices == index);
        }
        // Only read live elements. Packed colors can have a NaN bit
        // pattern, so read them as bytes even when alpha is opaque.
        if (particles > 0)
        {
            Check(vertices && (!paired || indices), "missing snapshot");
            var bytes = vertices.GetRawTextureData();
            var single = (mode & Option.PerParticle) != 0;
            int active = Math.Min(8, particles * (single ? 1 : 4));
            for (int i = 0; i < active * stride; i++)
            {
                if (color && i % stride == 6)
                {
                    for (int j = 0; j < 4; j++) Note(bytes[4 * i + j]);
                }
                else Note(vertices.GetPixel(i % vertices.width, i / vertices.width).r);
            }
            if (paired)
            {
                bool two = (mode & Option.IncludeParticleIndices) != 0;
                for (int i = 0; i < Math.Min(single ? 6 : 12, count); i++)
                {
                    var c = indices.GetPixel(i % indices.width, i / indices.width);
                    Note(c.r);
                    if (two) Note(c.g);
                }
            }
        }
        End();
    }

    void Fill(int n)
    {
        var points = new PS.Particle[n];
        for (int i = 0; i < n; i++)
            points[i] = new PS.Particle {
                position = i == 0 ? new Vector3(1, 2, 3) : new Vector3(-2, 1, -1),
                velocity = new Vector3(2, -3, 1),
                startSize = i == 0 ? .25f : .5f,
                startColor = i == 0 ? new Color32(32, 64, 96, 128) : new Color32(128, 255, 255, 255),
                startLifetime = 3, remainingLifetime = 3, randomSeed = (uint)(i + 44)
            };
        source.SetParticles(points, n);
    }

    void Clear()
    {
        if (vertices) Destroy(vertices);
        if (indices) Destroy(indices);
        vertices = indices = null;
    }

    void Start()
    {
        viewpoint = Camera.main;
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = source.main;
        main.maxParticles = 320;
        main.loop = false;
        main.startSize = .25f;
        main.startSpeed = 0;
        main.startLifetime = 3;
        var shape = source.shape;
        var emission = source.emission;
        shape.enabled = emission.enabled = false;
        emitter = source.GetComponent<ParticleSystemRenderer>();
        emitter.renderMode = ParticleSystemRenderMode.Billboard;
        emitter.applyActiveColorSpace = false;
        source.randomSeed = 42;
        source.Play(false);
        source.Simulate(0, false, false, false);
        Capture(0, Option.Default, 9, 2, true);
        Fill(2);
        Capture(2, Option.PerVertex, 9, 0, true);
        Capture(2, Option.Default, 9, 1, true);
        Clear();
        Capture(2, Option.PerVertex, 9, 3, true);
        Capture(2, Option.PerVertex, 9, 2, true);
        Clear();
        Capture(2, Option.PerVertex | Option.IncludeParticleIndices, 9, 3, true);
        Clear();
        Capture(2, Option.PerParticle, 9, 2, true);
        Clear();
        emitter.SetActiveVertexStreams(new List<Channel> {
            Channel.Position, Channel.UV, Channel.Velocity, Channel.SizeXYZ, Channel.AgePercent
        });
        Capture(2, Option.PerVertex, 12, 3, false);
        Capture(2, Option.PerParticle, 12, 0, false);
        Clear();
        emitter.SetActiveVertexStreams(new List<Channel> { Channel.Position, Channel.UV });
        foreach (int n in new [] {1, 16, 17, 22, 32, 129, 1, 0})
        {
            Fill(n);
            Capture(n, Option.PerVertex, 5, 2, false);
        }
        Clear();
        complete = true;
    }
}
