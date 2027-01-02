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
    throw new InvalidOperationException("Use a clean, private Furnace project.");
var lastPath = last.path;
const string source = "Assets/FurnaceClient.unity";
const string client="Furnace";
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
    var trial = new GameObject("Client").AddComponent<FurnaceTrial>();
    if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
        throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
    const string root = "Assets/FurnaceProfile";
    const string profile = root + "/Forward.asset";
    if (!AssetDatabase.IsValidFolder(root))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "FurnaceProfile")))
            throw new InvalidOperationException("Cannot create the renderer folder.");
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        renderer.renderingMode = RenderingMode.Forward;
        AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
        var feature = ScriptableObject.CreateInstance<ComputeShaderScreenInOutRenderFeature>();
        feature.name = "ComputeShaderScreenInOutRenderFeature";
        AssetDatabase.AddObjectToAsset(feature, renderer);
        using (var data = new SerializedObject(feature))
        {
            var HeatmapComputeShader = AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/Furnace/HeatMapCompute.compute");
            if (!HeatmapComputeShader) throw new InvalidOperationException("Import HeatMapCompute.compute from the URP compute samples.");
            data.FindProperty("HeatmapComputeShader").objectReferenceValue = HeatmapComputeShader;
            var HeatmapBrightnessComputeShader = AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/Furnace/HeatmapBrightnessCompute.compute");
            if (!HeatmapBrightnessComputeShader) throw new InvalidOperationException("Import HeatmapBrightnessCompute.compute from the URP compute samples.");
            data.FindProperty("HeatmapBrightnessComputeShader").objectReferenceValue = HeatmapBrightnessComputeShader;
            data.ApplyModifiedPropertiesWithoutUndo();
        }
        renderer.rendererFeatures.Add(feature);
        using (var fields = new SerializedObject(renderer))
        {
            var ids = fields.FindProperty("m_RendererFeatureMap");
            if (ids != null)
            {
                ids.arraySize = 1;
                if (!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(feature, out string guid, out long featureId))
                    throw new InvalidOperationException("Feature identifier");
                ids.GetArrayElementAtIndex(0).longValue = featureId;
                fields.ApplyModifiedPropertiesWithoutUndo();
            }
        }
        EditorUtility.SetDirty(renderer);
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        pipeline.msaaSampleCount = 1;
        pipeline.supportsHDR = false;
        pipeline.renderScale = 1f;
        AssetDatabase.CreateAsset(pipeline, profile);
        AssetDatabase.SaveAssets();
    }
    // The feature samples and copies the camera color. Give it a texture
    // with an actual descriptor, including in an offscreen player.
    var configured = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(root + "/Renderer.asset");
    if (!configured) throw new InvalidOperationException("Missing renderer.");
    if (configured.intermediateTextureMode != IntermediateTextureMode.Always)
    {
        configured.intermediateTextureMode = IntermediateTextureMode.Always;
        EditorUtility.SetDirty(configured);
        AssetDatabase.SaveAssets();
    }
    var selected = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
    if (!selected) throw new InvalidOperationException("No URP asset.");
    GraphicsSettings.defaultRenderPipeline = selected;
    AssetDatabase.SaveAssets();
    camera.backgroundColor = new Color(.015f,.015f,.03f,1);
    camera.clearFlags = CameraClearFlags.SolidColor;
    camera.GetUniversalAdditionalCameraData();
    trial.output = camera;
    camera.orthographic = true;
    camera.orthographicSize = 3;
    if (!selected.scriptableRenderer.GetType().Name.Contains("UniversalRenderer"))
        throw new InvalidOperationException("Unexpected renderer");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/FurnaceTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_FURNACE_PLAYER" },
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
