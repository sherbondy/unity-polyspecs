using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Dockyard/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Dockyard project.");
var lastPath = last.path;
const string source = "Assets/DockyardClient.unity";
const string client="Dockyard";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    new GameObject("Main Camera"){tag="MainCamera"}.AddComponent<Camera>();
    var root=new GameObject("Board",typeof(RectTransform),typeof(Canvas));
    var board=(RectTransform)root.transform;
    root.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    board.sizeDelta=new Vector2(400,300);
    board.localScale=Vector3.one*.01f;
    board.localPosition=new Vector3(-.4f,.3f,5);
    board.localRotation=Quaternion.Euler(5,13,8);
    RectTransform Make(string name,RectTransform parent){
        var rt=(RectTransform)new GameObject(name,typeof(RectTransform)).transform;
        rt.SetParent(parent,false);
        return rt;
    }
    var frame=Make("Client",board);
    frame.sizeDelta=new Vector2(220,140);
    frame.pivot=new Vector2(.35f,.65f);
    var card=Make("Card",frame);
    card.gameObject.AddComponent<UnityEngine.UI.Image>().color=new Color(.13f,.6f,.55f);
    var label=Make("Chip",card);
    label.anchoredPosition=new Vector2(10,6);
    label.sizeDelta=new Vector2(16,11);
    label.gameObject.AddComponent<UnityEngine.UI.Image>().color=new Color(1f,.65f,.07f);
    var trial=frame.gameObject.AddComponent<DockyardTrial>();
    trial.card=card;trial.frame=frame;trial.label=label;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/DockyardTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 4f / 3f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_DOCKYARD_PLAYER" },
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
