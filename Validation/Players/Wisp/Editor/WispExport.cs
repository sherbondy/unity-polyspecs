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
    !Application.dataPath.EndsWith("/.work/Unity67/Wisp/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Wisp project.");
var lastPath = last.path;
// This Shader Graph targets the Universal pipeline. Preserve the source
// project's renderer and color space for both the Lens and the reference.
var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(
    "Assets/Settings/URP/UniversalRenderPipelineAsset.asset");
var original = GraphicsSettings.defaultRenderPipeline;
if (!pipeline || original || QualitySettings.renderPipeline || PlayerSettings.colorSpace != ColorSpace.Gamma)
    throw new InvalidOperationException("Expected a fresh Wisp project with the Bagel Express pipeline.");
const string source = "Assets/WispClient.unity";
const string client="Wisp";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    GraphicsSettings.defaultRenderPipeline = pipeline;
    AssetDatabase.SaveAssets();
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<WispTrial>();
    const string panelAsset = "Assets/WispPanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.scale = 1f;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(128, 80, 24, RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,"Assets/WispSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    panel.extraVertexChannels = UnityEngine.UIElements.ExtraVertexChannels.TexCoord1
        |UnityEngine.UIElements.ExtraVertexChannels.TexCoord2|UnityEngine.UIElements.ExtraVertexChannels.TexCoord3;
    EditorUtility.SetDirty(panel);
    AssetDatabase.SaveAssetIfDirty(panel);
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;
    trial.surface = panel.targetTexture;

    trial.effect=AssetDatabase.LoadAssetAtPath<Material>("Assets/UI/Runtime/B14_Materials/SeasonParticles.mat");
    if(!trial.effect)throw new InvalidOperationException("Missing graph material");
    const string themePath="Assets/WispSwitch.uss";
    const string rule=".spark { -unity-material: url(\"/Assets/UI/Runtime/B14_Materials/SeasonParticles.mat\"); }\n";
    if(!File.Exists(themePath))File.WriteAllText(themePath,rule);
    if(File.ReadAllText(themePath)!=rule)throw new InvalidOperationException("WispSwitch name in use");
    AssetDatabase.ImportAsset(themePath,ImportAssetOptions.ForceSynchronousImport);
    trial.theme=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.StyleSheet>(themePath);
    if(!trial.theme)throw new InvalidOperationException("Missing style rule");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/WispTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_WISP_PLAYER" },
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
    if (GraphicsSettings.defaultRenderPipeline != original)
    {
        GraphicsSettings.defaultRenderPipeline = original;
        AssetDatabase.SaveAssets();
    }
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
