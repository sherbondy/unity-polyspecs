using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Overprint/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/PanelTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Overprint project.");
var lastPath = last.path;
const string source = "Assets/OverprintClient.unity";
const string client="Overprint";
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
    var trial = new GameObject("Client").AddComponent<OverprintTrial>();
    const string panelAsset = "Assets/OverprintPanel.asset";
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
        AssetDatabase.CreateAsset(surface,"Assets/OverprintSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;
    const string basePath = "Assets/Overprint.uss";
    const string xmlPath = "Assets/Overprint.uxml";
    string css = ".card { width: 213px; height: 45px; flex-grow: 0; flex-shrink: 0; border-top-width: 2px; padding-left: 9px; opacity: 0.75; background-color: rgb(128,192,64); }\n.card.hot { width: 172px; opacity: 0.3; padding-left: 12px; background-color: rgb(64,0,128); }\n";
    string xml = "<ui:UXML xmlns:ui=\"UnityEngine.UIElements\"><Style src=\"Overprint.uss\" /><ui:VisualElement name=\"source\" class=\"card\" style=\"width: 143px; opacity: 0.45; padding-left: 13px;\"/><ui:VisualElement name=\"cascade\" class=\"card\"/></ui:UXML>";
    void Import(string path, string value)
    {
        if (!File.Exists(path)) File.WriteAllText(path, value);
        else if (File.ReadAllText(path) != value) throw new InvalidOperationException("File exists");
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
    }
    Import(basePath, css);
    Import(xmlPath, xml);
    trial.board.visualTreeAsset = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.VisualTreeAsset>(xmlPath);
    if (!trial.board.visualTreeAsset) throw new InvalidOperationException("Tree import");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/OverprintTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_OVERPRINT_PLAYER" },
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
