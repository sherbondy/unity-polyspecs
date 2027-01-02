using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Eclipse project.");
var lastPath = last.path;
const string source = "Assets/EclipseClient.unity";
const string client="Eclipse";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
var originalPipeline=GraphicsSettings.defaultRenderPipeline;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<EclipseTrial>();
    if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
        throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
    const string root = "Assets/EclipseProfile";
    const string profile = root + "/Forward.asset";
    if (!AssetDatabase.IsValidFolder(root))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "EclipseProfile")))
            throw new InvalidOperationException("Cannot create the renderer folder.");
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        renderer.renderingMode = RenderingMode.Forward;
        AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
        var dark = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        dark.SetColor("_BaseColor", Color.black);
        AssetDatabase.CreateAsset(dark, root + "/Stripe.mat");
        EditorUtility.SetDirty(renderer);
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        pipeline.msaaSampleCount = 1;
        pipeline.supportsHDR = false;
        pipeline.renderScale = 1f;
        AssetDatabase.CreateAsset(pipeline, profile);
        AssetDatabase.SaveAssets();
    }
    var selected = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
    if (!selected) throw new InvalidOperationException("No URP asset.");
    GraphicsSettings.defaultRenderPipeline = selected;
    AssetDatabase.SaveAssets();
    camera.backgroundColor = new Color(.015f,.015f,.03f,1);
    camera.clearFlags = CameraClearFlags.SolidColor;
    camera.GetUniversalAdditionalCameraData();
    // A standalone batch player cannot present to a screen. Both players
    // use this same camera attachment and viewport for the comparison.
    const string target = root + "/Output.renderTexture";
    if (!File.Exists(target))
        AssetDatabase.CreateAsset(new RenderTexture(800, 600, 24, RenderTextureFormat.ARGB32), target);
    camera.targetTexture = AssetDatabase.LoadAssetAtPath<RenderTexture>(target);
    if (!camera.targetTexture) throw new InvalidOperationException("No camera attachment.");
    trial.output = camera;
    camera.transform.position = new Vector3(1,2,-3);
    camera.nearClipPlane = .5f;
    camera.farClipPlane = 20;
    camera.fieldOfView = 60;
    camera.orthographicSize = 6;
    camera.aspect = 4f/3;
    var eye = camera.transform.position;
    for (int i = 0; i < 2; i++)
    {
        var item = GameObject.CreatePrimitive(PrimitiveType.Cube);
        item.name = i == 0 ? "Marker" : "Distant";
        item.layer = i == 0 ? 0 : 3;
        item.transform.position = eye + Vector3.forward * (3+i*3);
        UnityEngine.Object.DestroyImmediate(item.GetComponent<BoxCollider>());
        item.GetComponent<Renderer>().sharedMaterial = AssetDatabase.LoadAssetAtPath<Material>(root + "/Stripe.mat");
    }
    trial.sun = new GameObject("Sun").AddComponent<Light>();
    trial.sun.type = LightType.Directional;
    trial.sun.color = new Color(.25f,.5f,.75f);
    trial.sun.intensity = 2;
    RenderSettings.sun = trial.sun;
    trial.spot = new GameObject("Spot").AddComponent<Light>();
    trial.spot.type = LightType.Spot;
    trial.spot.transform.position = eye + Vector3.forward*2;
    trial.spot.spotAngle = 60;
    trial.spot.innerSpotAngle = 35;
    trial.spot.range = 3;
    trial.spot.color = Color.green;
    trial.local = new GameObject("Local").AddComponent<Light>();
    trial.local.type = LightType.Point;
    trial.local.transform.position = eye + Vector3.forward*5;
    trial.local.range = 4;
    trial.local.color = Color.red;
    trial.local.intensity = 3;
    foreach (var light in new[]{trial.sun,trial.spot,trial.local})
    {
        light.shadows = LightShadows.Hard;
        light.shadowNearPlane = .2f;
    }
    if (!selected.scriptableRenderer.GetType().Name.Contains("UniversalRenderer"))
        throw new InvalidOperationException("Unexpected renderer");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/EclipseTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_ECLIPSE_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (GraphicsSettings.defaultRenderPipeline != originalPipeline) { GraphicsSettings.defaultRenderPipeline = originalPipeline; AssetDatabase.SaveAssets(); }
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
