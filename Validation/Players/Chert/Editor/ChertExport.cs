using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Chert/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/AtomTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Chert project.");
var lastPath = last.path;
const string source = "Assets/ChertClient.unity";
const string client="Chert";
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
    var trial = new GameObject("Client").AddComponent<ChertTrial>();
    var origin = new GameObject("XR Origin").AddComponent<Unity.XR.CoreUtils.XROrigin>();
    var offset = new GameObject("Floor");
    offset.transform.SetParent(origin.transform, false);
    camera.transform.SetParent(offset.transform, false);
    camera.transform.localPosition = Vector3.zero;
    camera.gameObject.AddComponent<UnityEngine.InputSystem.XR.TrackedPoseDriver>();
    origin.CameraFloorOffsetObject = offset;
    origin.CameraYOffset = 0f;
    origin.Camera = camera;
    var template = new GameObject("Point Template");
    template.SetActive(false);
    trial.template = template.AddComponent<UnityEngine.XR.ARFoundation.ARPointCloud>();
    template.AddComponent<MeshFilter>();
    var ink = new Material(Shader.Find("Unlit/Color")) { name = "Point Ink", color = Color.green };
    template.AddComponent<MeshRenderer>().sharedMaterial = ink;
    template.AddComponent<UnityEngine.XR.ARFoundation.ARPointCloudMeshVisualizer>();
    template.SetActive(true);
    var markers = new GameObject("Particle Template");
    markers.SetActive(false);
    trial.markers = markers.AddComponent<UnityEngine.XR.ARFoundation.ARPointCloud>();
    var dust = markers.AddComponent<ParticleSystem>();
    var main = dust.main;
    main.playOnAwake = false;
    main.startSize = .015f;
    var emission = dust.emission;
    emission.enabled = false;
    markers.GetComponent<ParticleSystemRenderer>().sharedMaterial = ink;
    markers.AddComponent<UnityEngine.XR.ARFoundation.ARPointCloudParticleVisualizer>();
    markers.SetActive(true);
    trial.manager = origin.gameObject.AddComponent<UnityEngine.XR.ARFoundation.ARPointCloudManager>();
    trial.manager.enabled = false;
    trial.manager.pointCloudPrefab = template;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/ChertTrace.js"), apiUsageFrame = -1,
        gameView = false
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CHERT_PLAYER" },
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
