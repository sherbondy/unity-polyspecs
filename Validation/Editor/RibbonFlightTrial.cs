using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PS = UnityEngine.ParticleSystem;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || previous.isDirty || SceneManager.sceneCount != 1 || PlayToLens.Enabled)
    throw new InvalidOperationException("Use a clean offline batch project");
var dir = Path.GetFullPath("Builds/RibbonFlight-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
var owned = new List<UnityEngine.Object>();
try
{
    SceneManager.SetActiveScene(scene);
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    camera.orthographic = true;
    camera.orthographicSize = .4f;
    camera.nearClipPlane = .01f;
    var shader = Shader.Find("Sprites/Default");
    if (!shader) throw new InvalidOperationException("Missing sprite shader");
    var stars = new Material(shader) { name = "Stars" };
    var silk = new Material(shader) { name = "Silk" };
    owned.Add(stars);
    owned.Add(silk);

    PS Make(string name, bool links)
    {
        var s = new GameObject(name).AddComponent<PS>();
        s.transform.localPosition = new Vector3(0, 0, 1);
        s.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        s.useAutoRandomSeed = false;
        s.randomSeed = 1024;
        var main = s.main;
        main.maxParticles = 32;
        main.startLifetime = 1;
        main.startSpeed = 0;
        main.gravityModifier = 0;
        main.loop = false;
        main.duration = 4;
        main.playOnAwake = false;
        main.simulationSpace = ParticleSystemSimulationSpace.Local;
        main.scalingMode = ParticleSystemScalingMode.Hierarchy;
        var e = s.emission;
        e.enabled = false;
        var sh = s.shape;
        sh.enabled = false;
        var t = s.trails;
        t.enabled = true;
        t.mode = links ? ParticleSystemTrailMode.Ribbon : ParticleSystemTrailMode.PerParticle;
        t.generateLightingData = true;
        t.minVertexDistance = .008f;
        t.ratio = 1;
        t.lifetime = .38f;
        t.dieWithParticles = false;
        t.inheritParticleColor = true;
        t.sizeAffectsWidth = true;
        t.ribbonCount = links ? 2 : 1;
        if (!links)
        {
            t.widthOverTrail = new PS.MinMaxCurve(1, AnimationCurve.Linear(0, 1, 1, .08f));
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) },
                new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(.08f, 1) });
            t.colorOverTrail = new PS.MinMaxGradient(g);
        }
        if (links)
        {
            var atlas = s.textureSheetAnimation;
            atlas.enabled = true;
            atlas.numTilesX = 4;
            atlas.numTilesY = 2;
            atlas.cycleCount = 3;
            atlas.frameOverTime = new PS.MinMaxCurve(1, AnimationCurve.Linear(0, .13f, 1, .92f));
            var custom = s.customData;
            custom.enabled = true;
            custom.SetMode(ParticleSystemCustomData.Custom1, ParticleSystemCustomDataMode.Vector);
            custom.SetVector(ParticleSystemCustomData.Custom1, 0,
                new PS.MinMaxCurve(2, AnimationCurve.Linear(0, .1f, 1, .9f)));
        }
        var renderer = s.GetComponent<ParticleSystemRenderer>();
        renderer.renderMode = ParticleSystemRenderMode.Billboard;
        renderer.sharedMaterial = stars;
        renderer.trailMaterial = silk;
        return s;
    }

    var demo = new GameObject("Flight").AddComponent<RibbonFlight>();
    demo.eye = camera;
    demo.jet = Make("Comets", false);
    demo.pennants = Make("Pennants", true);
    var options = new PolySpecs.Editor.BuildOptions {
        includeAudio = false, recordFrameIntervals = true, apiUsageFrame = 151,
        packageId = "dev.polyspecs.tests.ribbonflight",
        extension = Path.GetFullPath("Inputs/RibbonFlightTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    demo.Begin();
    owned.AddRange(new[] { demo.strip, demo.ribbon, demo.heads, demo.flags });
    object Read(Mesh m) => new {
        v = m.vertices.Select(p => new[] {p.x, p.y, p.z}).ToArray(),
        n = m.normals.Select(p => new[] {p.x, p.y, p.z}).ToArray(),
        t = m.tangents.Select(p => new[] {p.x, p.y, p.z, p.w}).ToArray(),
        c = m.colors32.Select(p => new[] {(int)p.r, p.g, p.b, p.a}).ToArray(),
        uv = m.uv.Select(p => new[] {p.x, p.y}).ToArray(),
        i = m.triangles
    };
    float[][] Pack(List<Vector4> data) => data.Select(v => new[] {v.x, v.y, v.z, v.w}).ToArray();
    var frames = new List<object>();
    for (int i = 1; i <= 160; ++i)
    {
        demo.Advance();
        if (demo.captures > frames.Count)
            frames.Add(new {
                demo.tick, demo.jetCount, demo.ribbonCount, demo.stored, demo.trailBuffer,
                demo.roundTrip, demo.streamCount, demo.restoredMaterial,
                attributes = new[] { Pack(demo.tiles), Pack(demo.phases), Pack(demo.vector),
                    Pack(demo.tint), Pack(demo.centers), Pack(demo.widths) },
                jet = Read(demo.strip), ribbon = Read(demo.ribbon), heads = Read(demo.heads)
            });
    }
    if (!demo.layout || frames.Count != 24 || !demo.restoredMaterial || !demo.roundTrip)
        throw new InvalidOperationException("Trail reference did not complete");
    var snapshot = new { unity = Application.unityVersion, linear = QualitySettings.activeColorSpace == ColorSpace.Linear, frames };
    File.WriteAllText(dir + "/reference.json", JsonConvert.SerializeObject(snapshot));
    if (report.accepted && report.signatureVerified) File.WriteAllText("Builds/latest-ribbonflight.txt", dir);
    return new { dir, demo.captures, report.methods, report.packageBytes, report.Failed, report.accepted, report.signatureVerified, report.issues };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var o in owned) if (o) UnityEngine.Object.DestroyImmediate(o);
}
