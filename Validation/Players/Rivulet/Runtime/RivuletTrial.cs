using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;
using Option = UnityEngine.ParticleSystemBakeTextureOptions;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RivuletTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[15900];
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

    void Capture(bool useMain)
    {
        var before = vertices;
        var index = indices;
        var count = useMain ?
            emitter.BakeTrailsTexture(ref vertices, ref indices, Option.PerVertex) :
            emitter.BakeTrailsTexture(ref vertices, ref indices, viewpoint, Option.PerVertex);
        Check(count > 0 && count % 6 == 0, "missing trail");
        Note(count);
        Note(source.particleCount);
        Note(before == vertices);
        Note(index == indices);
        Note((int)vertices.format); Note((int)indices.format);
        Note(vertices.width); Note(vertices.height); Note(indices.width); Note(indices.height);
        Note((int)vertices.filterMode); Note((int)indices.wrapMode);
        var bytes = vertices.GetRawTextureData();
        // Span all triangles so a second trail cannot connect to the first.
        int last = -1;
        for (int i = 0; i < count; i++)
        {
            float id = indices.GetPixel(i % indices.width, i / indices.width).r;
            Note(id);
            last = Mathf.Max(last, (int)id);
        }
        Check(last >= 3, "missing ribbon vertices");
        for (int i = 0; i < (last + 1) * 6; i++)
        {
            if (i % 6 == 3)
            {
                for (int j = 0; j < 4; j++) Note(bytes[4 * i + j]);
            }
            else Note(vertices.GetPixel(i % vertices.width, i / vertices.width).r);
        }
        End();
    }

    void Start()
    {
        viewpoint = Camera.main;
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = source.main;
        main.maxParticles = 12;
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
        var trails = source.trails;
        trails.enabled = true;
        trails.ratio = 1;
        trails.minVertexDistance = .01f;
        trails.sizeAffectsLifetime = false;
        trails.lifetime = 2;
        source.Play(false);
        source.Simulate(0, false, false, false);
        var point = new PS.EmitParams {
            position = new Vector3(1, 2, 3), startColor = new Color32(32, 64, 96, 128),
            randomSeed = 44, velocity = new Vector3(2, -3, 1)
        };
        source.Emit(point, 1);
        point.position = new Vector3(-2, 1, -1);
        point.startSize = .5f;
        point.randomSeed = 57;
        point.startColor = new Color32(128, 255, 255, 255);
        source.Emit(point, 1);
        Check(source.particleCount == 2, "wrong emission count");
        for (int i = 0; i < 6; i++)
        {
            source.Simulate(.05f, false, false, false);
            Capture((i & 1) == 1);
        }
        Destroy(vertices);
        Destroy(indices);
        complete = true;
    }
}
