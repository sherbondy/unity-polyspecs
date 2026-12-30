using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Bowsprit/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/PanelTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Bowsprit project.");
var lastPath = last.path;
const string source = "Assets/BowspritClient.unity";
const string client="Bowsprit";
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
    var trial = new GameObject("Client").AddComponent<BowspritTrial>();
    const string panelAsset = "Assets/BowspritPanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.renderMode=UnityEngine.UIElements.PanelRenderMode.WorldSpace;
        using(var so=new SerializedObject(panel)){
            so.FindProperty("m_PixelsPerUnit").floatValue=1000;
            so.FindProperty("m_ColliderUpdateMode").intValue=1;
            so.ApplyModifiedPropertiesWithoutUndo();
        }
        AssetDatabase.CreateAsset(panel,panelAsset);
        AssetDatabase.SaveAssets();
    }
    var host = new GameObject("Bowsprit");
    host.SetActive(false);
    trial.board=host.AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings=panel;
    using(var doc=new SerializedObject(trial.board)){
        doc.FindProperty("m_WorldSpaceSizeMode").intValue=1;
        doc.FindProperty("m_WorldSpaceWidth").floatValue=400;
        doc.FindProperty("m_WorldSpaceHeight").floatValue=200;
        doc.FindProperty("m_Pivot").intValue=0;
        doc.ApplyModifiedPropertiesWithoutUndo();
    }
    host.SetActive(true);
    camera.transform.position=new Vector3(0,0,-1);
    const string surfacePath = "Assets/BowspritView.renderTexture";
    var surface = AssetDatabase.LoadAssetAtPath<RenderTexture>(surfacePath);
    if (!surface) {
        if (File.Exists(surfacePath)) throw new InvalidOperationException("Render target in use");
        surface = new RenderTexture(384,240,24,RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,surfacePath);
        AssetDatabase.SaveAssets();
    }
    // Batch players repaint only panels with an offscreen target.
    panel.targetTexture=surface;
    EditorUtility.SetDirty(panel);
    AssetDatabase.SaveAssetIfDirty(panel);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/BowspritTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_BOWSPRIT_PLAYER" },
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
