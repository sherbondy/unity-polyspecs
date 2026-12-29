using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.VFX;
using UnityEngine.SceneManagement;
using VfxBaker = PolySpecs.Editor.VfxBaker;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Bubbles/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Bubbles project.");
const string source = "Assets/BubblesClient.unity";
const string profile = "Assets/BubblesProfile/Forward.asset";
const string client = "Bubbles";
const string token = "PolySpecs.Tests.Bubbles.Active";
var state = SessionState.GetString(token, "");
bool saved = state.StartsWith("waiting|",StringComparison.Ordinal);
if (saved && (last.path != source || !last.GetRootGameObjects().Any(o=>o.GetComponent<BubblesTrial>()) ||
    AssetDatabase.GetAssetPath(GraphicsSettings.defaultRenderPipeline) != profile))
    throw new InvalidOperationException("The private capture scene changed.");
if (!saved && (File.Exists(source) || VfxBaker.Busy || state.Length != 0))
    throw new InvalidOperationException("Use an idle test project with no capture in progress.");
if (saved && VfxBaker.Busy)
    return new { pending=true, progress=VfxBaker.Status };
var lastPath = saved ? state.Substring("waiting|".Length) : last.path;
var originalPipeline = saved ? null : GraphicsSettings.defaultRenderPipeline;
bool pending = false;
try
{
    if (!saved)
    {
        if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null || !SystemInfo.supportsComputeShaders)
            throw new InvalidOperationException("Bake the visual effects with compute support and graphics enabled.");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var camera = new GameObject("Main Camera").AddComponent<Camera>();
        camera.tag="MainCamera";
        camera.transform.position = new Vector3(0, 0, -10);
        var trial = new GameObject("Client").AddComponent<BubblesTrial>();
        if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
            throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
        const string root = "Assets/BubblesProfile";
        if (!AssetDatabase.IsValidFolder(root))
        {
            if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "BubblesProfile")))
                throw new InvalidOperationException("Cannot create the renderer folder.");
            var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
            renderer.renderingMode = RenderingMode.Forward;
            AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
            var pipeline = UniversalRenderPipelineAsset.Create(renderer);
            pipeline.msaaSampleCount = 1;
            pipeline.supportsHDR = false;
            pipeline.maxAdditionalLightsCount = 2;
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
        VisualEffect Effect(string guid, string label)
        {
            var path = AssetDatabase.GUIDToAssetPath(guid);
            var graph = AssetDatabase.LoadAssetAtPath<VisualEffectAsset>(path);
            if (!graph) throw new InvalidOperationException("The graph is missing or not imported. " + label);
            var emitter = new GameObject(label);
            emitter.SetActive(false);
            var fx = emitter.AddComponent<VisualEffect>();
            fx.visualEffectAsset = graph;
            fx.resetSeedOnPlay = false;
            fx.startSeed = 317;
            return fx;
        }
        trial.bubbles = Effect("3019faea6fd6a3a4d853afc2c3284a70", "Bubbles");
        trial.gems = Effect("0beb290da601474458ad7d05ebb4212d", "First goal");
        trial.reward = Effect("76d742cfc59c9b7498d63ac7401d2280", "Finish");
        trial.variant = Effect("3019faea6fd6a3a4d853afc2c3284a70", "Large bubbles");
        trial.variant.SetFloat("EffectSizeMultiplier", 2f);
        trial.ink = trial.reward.visualEffectAsset;
        saved = EditorSceneManager.SaveScene(scene, source);
        if (!saved) throw new InvalidOperationException("Cannot save client.");
        var work = VfxBaker.PrepareAsync(false);
        if (!work.IsCompleted)
        {
            // Let the Editor pump graphics updates between Pipeline calls.
            SessionState.SetString(token,"waiting|" + lastPath);
            pending = true;
            return new { pending, progress=VfxBaker.Status };
        }
        work.GetAwaiter().GetResult();
    }
    if (VfxBaker.Errors != 0 || VfxBaker.Baked + VfxBaker.Cached != 4 || VfxBaker.Empty != 1)
        throw new InvalidOperationException("Expected four visible effects and one transparent state. " + VfxBaker.Status);
    var warm = VfxBaker.PrepareAsync(false);
    if (!warm.IsCompletedSuccessfully || VfxBaker.Busy || VfxBaker.Cached != 4 || VfxBaker.Empty != 1 || VfxBaker.Baked != 0)
        throw new InvalidOperationException("Graph cache did not validate. " + VfxBaker.Status);
    var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
    if (Directory.Exists(dir)) throw new InvalidOperationException("Expected an unused build path.");
    Directory.CreateDirectory(dir);
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/BubblesTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_BUBBLES_PLAYER" },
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
    if (!pending)
    {
        if (VfxBaker.Busy) VfxBaker.Cancel();
        SessionState.EraseString(token);
        if (GraphicsSettings.defaultRenderPipeline != originalPipeline) { GraphicsSettings.defaultRenderPipeline = originalPipeline; AssetDatabase.SaveAssets(); }
        if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
        else EditorSceneManager.OpenScene(lastPath);
        if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
    }
}
