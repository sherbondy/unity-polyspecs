using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Simulation;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Trident/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Trident project.");
var lastPath = last.path;
const string source = "Assets/TridentClient.unity";
const string client="Trident";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    var rig=new GameObject("XR Origin");
    var floor=new GameObject("Origin Offset");
    floor.transform.SetParent(rig.transform,false);
    camera.transform.SetParent(floor.transform,false);
    var origin=rig.AddComponent<Unity.XR.CoreUtils.XROrigin>();
    origin.Origin=rig;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=camera;
    origin.CameraYOffset=0;
    const string sourcePath="Assets/Trident/XR Interaction Simulator/XR Interaction Simulator.prefab";
    var sourcePrefab=AssetDatabase.LoadAssetAtPath<GameObject>(sourcePath);
    if(!sourcePrefab)throw new InvalidOperationException("Import the XR Interaction Simulator sample from XRI 3.7.");
    var root=(GameObject)PrefabUtility.InstantiatePrefab(sourcePrefab);
    var trial = new GameObject("Client").AddComponent<TridentTrial>();
    trial.rig=root.GetComponent<XRInteractionSimulator>();
    trial.manager=root.GetComponent<SimulatedDeviceLifecycleManager>();
    trial.hands=root.GetComponent<SimulatedHandPlaybackManager>();
    if(!trial.rig||!trial.manager||!trial.hands||!trial.rig.interactionSimulatorUI)
        throw new InvalidOperationException("Check the original simulator prefab and UI.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/TridentTrace.js"), apiUsageFrame = -1,
        gameView = false, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_TRIDENT_PLAYER" },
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
