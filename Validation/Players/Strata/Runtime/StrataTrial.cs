using System;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;
using Distribution = UnityEngine.ParticleSystemShapeMultiModeValue;

#pragma warning disable 0618, 0612

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StrataTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[2400];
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


    void Curve(PS.MinMaxCurve v)
    {
        Note((int)v.mode); Note(v.curveMultiplier); Note(v.constantMin); Note(v.constantMax);
    }

    void Record(PS.ShapeModule s)
    {
        Note(s.enabled); Note((int)s.shapeType);
        Note(s.radius); Note(s.radiusThickness); Note(s.length); Note(s.angle);
        Note(s.arc); Note(s.donutRadius); Note(s.boxThickness);
        Note(s.position); Note(s.rotation); Note(s.scale);
        Note(s.alignToDirection); Note(s.randomDirectionAmount);
        Note(s.sphericalDirectionAmount); Note(s.randomPositionAmount);
        Note((int)s.radiusMode); Note(s.radiusSpread); Curve(s.radiusSpeed); Note(s.radiusSpeedMultiplier);
        Note((int)s.arcMode); Note(s.arcSpread); Curve(s.arcSpeed); Note(s.arcSpeedMultiplier);
        Note((int)s.meshSpawnMode); Note(s.meshSpawnSpread); Curve(s.meshSpawnSpeed); Note(s.meshSpawnSpeedMultiplier);
        Note(s.useMeshMaterialIndex); Note(s.meshMaterialIndex); Note((int)s.meshShapeType);
        Note(s.useMeshColors); Note(s.normalOffset);
        Note(s.mesh != null); Note(s.meshRenderer != null); Note(s.skinnedMeshRenderer != null);
        Note(s.sprite != null); Note(s.spriteRenderer != null); Note(s.texture != null);
        Note((int)s.textureClipChannel); Note(s.textureClipThreshold);
        Note(s.textureColorAffectsParticles); Note(s.textureAlphaAffectsParticles);
        Note(s.textureBilinearFiltering); Note(s.textureUVChannel);
        Note(s.box); Note(s.meshScale); Note(s.randomDirection);
        End();
    }

    void Sources(PS.ShapeModule s)
    {
        var tex = new Texture2D(8, 8, TextureFormat.RGBA32, false);
        var rgba = new Color32[64];
        for (int j = 0; j < rgba.Length; j++) rgba[j] = new Color32((byte)(j * 3), 123, 80, 252);
        tex.SetPixels32(rgba); tex.Apply(false);
        var icon = Sprite.Create(tex, new Rect(0, 0, 8, 8), new Vector2(.5f, .5f), 4, 0, SpriteMeshType.FullRect);
        var badge = new GameObject("Badge").AddComponent<SpriteRenderer>();
        badge.sprite = icon;
        var plate = new GameObject("Plate");
        var mesh = new Mesh();
        mesh.vertices = new[] { Vector3.zero, Vector3.right, Vector3.up };
        mesh.triangles = new[] { 0, 1, 2 };
        mesh.RecalculateNormals();
        plate.AddComponent<MeshFilter>().sharedMesh = mesh;
        var renderer = plate.AddComponent<MeshRenderer>();
        var skinned = new GameObject("Cloth").AddComponent<SkinnedMeshRenderer>();
        s.mesh = mesh; s.meshRenderer = renderer; s.skinnedMeshRenderer = skinned;
        s.sprite = icon; s.spriteRenderer = badge; s.texture = tex;
        Check(s.sprite == icon && s.mesh == mesh && s.texture == tex, "Asset links");
        Check(s.meshRenderer == renderer && s.skinnedMeshRenderer == skinned && s.spriteRenderer == badge, "Renderer links");
        Record(s);
        s.mesh = null; s.meshRenderer = null; s.skinnedMeshRenderer = null;
        s.sprite = null; s.spriteRenderer = null; s.texture = null;
        Destroy(badge.gameObject); Destroy(plate); Destroy(skinned.gameObject);
        Destroy(mesh); Destroy(icon); Destroy(tex);
    }

    void Spread(PS.ShapeModule s, ParticleSystemShapeType type, float degrees, int particles, bool offset)
    {
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        source.randomSeed = 169;
        s.shapeType = type;
        s.radius = 1;
        s.radiusThickness = 0;
        s.arc = degrees;
        s.angle = 30;
        s.arcMode = s.radiusMode = Distribution.BurstSpread;
        s.arcSpread = s.radiusSpread = 0;
        s.alignToDirection = false;
        s.randomDirectionAmount = s.randomPositionAmount = s.sphericalDirectionAmount = 0;
        s.position = offset ? new Vector3(3, -1, .5f) : Vector3.zero;
        s.rotation = offset ? new Vector3(0, 90, 0) : Vector3.zero;
        s.scale = offset ? new Vector3(2, 1, 3) : Vector3.one;
        source.Emit(particles);
        var data = new PS.Particle[particles];
        int n = source.GetParticles(data);
        Check(n == particles, "Burst size");
        Note((int)s.shapeType); Note(n);
        for (int j = 0; j < n; j++)
        {
            Note(data[j].position);
            Note(data[j].velocity);
        }
        End();
    }

    void Start()
    {
        source.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = source.main;
        main.startSpeed = 2; main.startSize = .125f; main.startLifetime = 6;
        main.simulationSpace = ParticleSystemSimulationSpace.Local;
        var s = source.shape;
        Record(s);
        s.enabled = true;
        s.shapeType = ParticleSystemShapeType.Donut;
        s.radius = 2; s.radiusThickness = .15f; s.arc = 45; s.angle = 23; s.length = 5;
        s.donutRadius = .45f; s.boxThickness = new Vector3(.1f, .6f, .25f);
        s.position = new Vector3(1, 2, 3); s.rotation = new Vector3(10, -20, 38);
        s.scale = new Vector3(2, 3, 5);
        s.randomDirectionAmount = .575f; s.sphericalDirectionAmount = .3f;
        s.randomPositionAmount = .4f; s.alignToDirection = true;
        s.radiusMode = Distribution.PingPong; s.radiusSpread = .25f;
        s.radiusSpeed = new PS.MinMaxCurve(2, 3); s.radiusSpeedMultiplier = 4;
        s.arcMode = Distribution.Loop; s.arcSpread = .125f; s.arcSpeed = 6; s.arcSpeedMultiplier = 7;
        s.meshSpawnMode = Distribution.BurstSpread; s.meshSpawnSpread = .0625f;
        s.meshSpawnSpeed = new PS.MinMaxCurve(.25f, .5f); s.meshSpawnSpeedMultiplier = 9;
        s.meshShapeType = ParticleSystemMeshShapeType.Edge; s.useMeshColors = false; s.normalOffset = -.1f;
        s.useMeshMaterialIndex = true; s.meshMaterialIndex = 2;
        s.textureClipChannel = ParticleSystemShapeTextureChannel.Green; s.textureClipThreshold = .25f;
        s.textureColorAffectsParticles = false; s.textureAlphaAffectsParticles = false;
        s.textureBilinearFiltering = false; s.textureUVChannel = 1;
        Record(s);
        s.randomDirection = false; s.box = new Vector3(9, 8, 7);
        Record(s);
        s.randomDirection = true; s.meshScale = 1.5f;
        Sources(s);
        for (int i = 0; i < 2; i++)
        {
            bool offset = i == 1;
            Spread(s, ParticleSystemShapeType.Circle, 360, 8, offset);
            Spread(s, ParticleSystemShapeType.Circle, 180, 5, offset);
            Spread(s, ParticleSystemShapeType.SingleSidedEdge, 360, 5, offset);
            Spread(s, ParticleSystemShapeType.Cone, 360, 4, offset);
            Spread(s, ParticleSystemShapeType.Cone, 60, 3, offset);
            Spread(s, ParticleSystemShapeType.Circle, 90, 1, offset);
        }
        complete = true;
    }
}
