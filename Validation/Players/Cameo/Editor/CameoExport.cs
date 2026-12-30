using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Cameo/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/PanelTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Cameo project.");
var lastPath = last.path;
const string source = "Assets/CameoClient.unity";
const string client="Cameo";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<CameoTrial>();
    const string panelAsset = "Assets/CameoPanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.scale = 1f;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(384, 240, 24, RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,"Assets/CameoSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;
    const string pixelsPath = "Assets/CameoInk.asset";
    var sampleInk = AssetDatabase.LoadAssetAtPath<Texture2D>(pixelsPath);
    if (!sampleInk)
    {
        if (File.Exists(pixelsPath)) throw new InvalidOperationException("Texture name in use");
        sampleInk = new Texture2D(24,16,TextureFormat.RGBA32,false);
        var colors = new Color32[24*16];
        for (int i=0;i<colors.Length;++i)
            colors[i]=i%24<8?new Color32(32,192,132,255):new Color32(192,96,16,255);
        sampleInk.SetPixels32(colors);
        sampleInk.Apply();
        AssetDatabase.CreateAsset(sampleInk,pixelsPath);
        AssetDatabase.SaveAssets();
    }
    trial.ink=sampleInk;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/CameoTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CAMEO_PLAYER" },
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
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
