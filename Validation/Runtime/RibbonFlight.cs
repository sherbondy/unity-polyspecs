using System.Collections.Generic;
using UnityEngine;
using PS = UnityEngine.ParticleSystem;

// This script runs unchanged in Unity and in the signed standalone Lens.
// Step manually so each mesh is sampled at the same simulation time.
public sealed class RibbonFlight : MonoBehaviour
{
    public Camera eye;
    public PS jet, pennants;
    public Mesh strip, ribbon, heads, flags;
    public List<Vector4> tiles, phases, vector, tint, centers, widths;
    public bool layout;
    public int tick, captures, stored, trailBuffer, streamCount, jetCount, ribbonCount;
    public bool roundTrip, restoredMaterial;
    PS.Particle[] saved;
    PS.Trails trailState;
    Material fabric;

    void Start() => Begin();
    void Update() => Advance();

    static void Fly(PS s, Vector3 position, Vector3 velocity, Color32 color, uint seed, float size, float life)
    {
        var p = new PS.EmitParams();
        p.startSize = size;
        p.position = position;
        p.startColor = color;
        p.velocity = velocity;
        p.startLifetime = life;
        p.randomSeed = seed;
        s.Emit(p, 1);
    }

    void ConfigureChannels()
    {
        var data = pennants.customData;
        data.enabled = true;
        data.SetMode(ParticleSystemCustomData.Custom1, ParticleSystemCustomDataMode.Vector);
        data.SetVectorComponentCount(ParticleSystemCustomData.Custom1, 4);
        data.SetVector(ParticleSystemCustomData.Custom1, 1, new PS.MinMaxCurve(-.75f));
        data.SetVector(ParticleSystemCustomData.Custom1, 2, new PS.MinMaxCurve(3));
        data.SetVector(ParticleSystemCustomData.Custom1, 3, new PS.MinMaxCurve(.125f));
        data.SetMode(ParticleSystemCustomData.Custom2, ParticleSystemCustomDataMode.Color);
        data.SetColor(ParticleSystemCustomData.Custom2, new PS.MinMaxGradient(new Color(.5f, .25f, 1, .75f)));
        var links = pennants.GetComponent<ParticleSystemRenderer>();
        links.normalDirection = .7f;
        var streams = new List<ParticleSystemVertexStream> {
            ParticleSystemVertexStream.Position, ParticleSystemVertexStream.Normal,
            ParticleSystemVertexStream.Tangent, ParticleSystemVertexStream.Color,
            ParticleSystemVertexStream.UV, ParticleSystemVertexStream.UV2,
            ParticleSystemVertexStream.AnimBlend, ParticleSystemVertexStream.AnimFrame,
            ParticleSystemVertexStream.AgePercent, ParticleSystemVertexStream.InvStartLifetime,
            ParticleSystemVertexStream.Custom1XYZW, ParticleSystemVertexStream.Custom2XYZW
        };
        links.SetActiveVertexStreams(streams);
        streams.Clear();
        links.GetActiveVertexStreams(streams);
        layout = streams.Count == links.activeVertexStreamsCount && links.normalDirection == .7f &&
            data.enabled && data.GetMode(ParticleSystemCustomData.Custom2) == ParticleSystemCustomDataMode.Color &&
            data.GetVectorComponentCount(ParticleSystemCustomData.Custom1) == 4 &&
            data.GetVector(ParticleSystemCustomData.Custom1, 1).constant == -.75f &&
            data.GetColor(ParticleSystemCustomData.Custom2).color.b == 1;
        links.SetActiveTrailVertexStreams(new List<ParticleSystemVertexStream> {
            ParticleSystemVertexStream.Position, ParticleSystemVertexStream.Normal,
            ParticleSystemVertexStream.Tangent, ParticleSystemVertexStream.Color,
            ParticleSystemVertexStream.UV, ParticleSystemVertexStream.Center,
            ParticleSystemVertexStream.VertexID, ParticleSystemVertexStream.PercentageAlongTrail,
            ParticleSystemVertexStream.TrailWidth
        });
    }

    public void Begin()
    {
        tick = captures = stored = trailBuffer = jetCount = ribbonCount = 0;
        restoredMaterial = roundTrip = false;
        saved = new PS.Particle[8];
        strip = new Mesh();
        ribbon = new Mesh();
        heads = new Mesh();
        flags = new Mesh();
        tiles = new List<Vector4>();
        phases = new List<Vector4>();
        vector = new List<Vector4>();
        tint = new List<Vector4>();
        centers = new List<Vector4>();
        widths = new List<Vector4>();
        ConfigureChannels();
        var r = jet.GetComponent<ParticleSystemRenderer>();
        fabric = r.trailMaterial;
        var streams = new List<ParticleSystemVertexStream>();
        r.GetActiveTrailVertexStreams(streams);
        r.SetActiveTrailVertexStreams(streams);
        streamCount = r.activeTrailVertexStreamsCount;
        Launch();
    }

    void Launch()
    {
        jet.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        pennants.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        var t = jet.trails;
        t.enabled = true;
        t.textureMode = ParticleSystemTrailTextureMode.Stretch;
        t.textureScale = Vector2.one;
        t.inheritParticleColor = true;
        t.sizeAffectsWidth = true;
        var links = pennants.trails;
        links.ribbonCount = 2;
        links.attachRibbonsToTransform = false;
        jet.Play(false);
        pennants.Play(false);
        Fly(jet, new Vector3(-.28f, .08f, 0), new Vector3(.36f, .04f, 0),
            new Color32(60, 239, 214, 240), 41, .022f, .85f);
        Fly(jet, new Vector3(.28f, .17f, 0), new Vector3(-.36f, -.04f, 0),
            new Color32(255, 212, 70, 255), 72, .016f, 1.2f);
        for (int i = 0; i < 8; ++i)
        {
            bool odd = i % 2 != 0;
            Fly(pennants, new Vector3((i - 3.5f) * .066f, odd ? -.09f : -.18f, 0),
                new Vector3(0, odd ? .022f : -.012f, 0),
                odd ? new Color32(249, 100, 135, 255) : new Color32(152, 138, 255, 235),
                (uint)i + 101u, .011f + i * .001f, 2.5f);
            // Separate birth times also exercise the ribbon ordering.
            pennants.Simulate(.01f, false, false, false);
        }
        pennants.Pause(false);
        jet.Pause(false);
    }

    void Measure()
    {
        var r = jet.GetComponent<ParticleSystemRenderer>();
        var links = pennants.GetComponent<ParticleSystemRenderer>();
        r.BakeTrailsMesh(strip, eye, ParticleSystemBakeMeshOptions.Default);
        links.BakeTrailsMesh(ribbon, eye, ParticleSystemBakeMeshOptions.Default);
        r.BakeMesh(heads, eye, ParticleSystemBakeMeshOptions.Default);
        links.BakeMesh(flags, eye, ParticleSystemBakeMeshOptions.Default);
        flags.GetUVs(0, tiles);
        flags.GetUVs(1, phases);
        flags.GetUVs(2, vector);
        flags.GetUVs(3, tint);
        ribbon.GetUVs(0, centers);
        ribbon.GetUVs(1, widths);
        jetCount = jet.particleCount;
        ribbonCount = pennants.particleCount;
        captures++;
    }

    public void Advance()
    {
        tick++;
        int phase = (tick - 1) % 80 + 1;
        if (phase == 1 && tick > 1) Launch();
        var t = jet.trails;
        var links = pennants.trails;
        if (phase == 9)
        {
            stored = jet.GetParticles(saved);
            trailBuffer = jet.GetTrails(ref trailState);
        }
        if (phase == 17)
        {
            jet.SetParticlesAndTrails(saved, trailState, stored);
            roundTrip = trailState.capacity >= trailBuffer && trailBuffer > 0;
        }
        if (phase == 22)
        {
            t.textureMode = ParticleSystemTrailTextureMode.Tile;
            t.textureScale = new Vector2(2, -.5f);
            links.ribbonCount = 1;
        }
        if (phase == 26) links.attachRibbonsToTransform = true;
        if (phase == 31)
        {
            t.inheritParticleColor = false;
            t.textureMode = ParticleSystemTrailTextureMode.RepeatPerSegment;
            links.ribbonCount = 2;
            links.attachRibbonsToTransform = false;
        }
        if (phase == 35)
        {
            var renderer = jet.GetComponent<ParticleSystemRenderer>();
            renderer.trailMaterial = null;
            renderer.trailMaterial = fabric;
            restoredMaterial = renderer.trailMaterial != null;
            t.inheritParticleColor = true;
            t.textureMode = ParticleSystemTrailTextureMode.DistributePerSegment;
        }
        if (phase == 42)
        {
            t.textureMode = ParticleSystemTrailTextureMode.Static;
            t.textureScale = new Vector2(1.5f, 1);
        }
        if (phase == 67)
        {
            jet.Clear(false);
            pennants.Clear(false);
        }
        if (phase < 67)
        {
            jet.Simulate(.025f, false, false, false);
            pennants.Simulate(.025f, false, false, false);
        }
        if (phase == 2 || phase == 8 || phase == 15 || phase == 17 || phase == 22 || phase == 26 ||
            phase == 31 || phase == 35 || phase == 42 || phase == 47 || phase == 60 || phase == 67)
            Measure();
    }
}
