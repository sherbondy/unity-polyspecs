using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Tuff/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/AtomTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Tuff project.");
var lastPath = last.path;
const string source = "Assets/TuffClient.unity";
const string client="Tuff";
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
    var trial = new GameObject("Client").AddComponent<TuffTrial>();
    var origin = new GameObject("XR Origin").AddComponent<Unity.XR.CoreUtils.XROrigin>();
    var offset = new GameObject("Floor");
    offset.transform.SetParent(origin.transform, false);
    camera.transform.SetParent(offset.transform, false);
    camera.transform.localPosition = Vector3.zero;
    camera.gameObject.AddComponent<UnityEngine.InputSystem.XR.TrackedPoseDriver>();
    origin.CameraFloorOffsetObject = offset;
    origin.CameraYOffset = 0f;
    origin.Camera = camera;
    var parent = new GameObject("Survey");
    parent.transform.SetParent(origin.transform, false);
    parent.transform.localScale = new Vector3(6, 4, 6);
    var component = parent.AddComponent<UnityEngine.XR.ARFoundation.ARMeshManager>();
    component.enabled = false;
    var template = new GameObject("Scan");
    template.SetActive(false);
    trial.template = template.AddComponent<MeshFilter>();
    template.AddComponent<MeshCollider>();
    template.AddComponent<MeshRenderer>().sharedMaterial = new Material(Shader.Find("Unlit/Color"))
        { name = "Survey", color = Color.cyan };
    trial.manager = component;
    component.meshPrefab = trial.template;
    component.density = .375f;
    component.concurrentQueueSize = 6;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/TuffTrace.js"), apiUsageFrame = -1,
        gameView = false
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_TUFF_PLAYER" },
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
