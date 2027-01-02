using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.AR.Inputs;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Filtering;

using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Calico/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/Surveyor/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Calico project.");
var lastPath = last.path;
const string source = "Assets/CalicoClient.unity";
const string client="Calico";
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
    var trial = new GameObject("Client").AddComponent<CalicoTrial>();
    var eye = trial.eye = new GameObject("Capture").AddComponent<Camera>();
    eye.enabled=false;
    eye.orthographic=true;
    eye.orthographicSize=1;
    eye.transform.position=new Vector3(0,0,-2);
    eye.clearFlags=CameraClearFlags.SolidColor;
    eye.backgroundColor=Color.black;
    eye.allowHDR=false;
    eye.allowMSAA=false;
    var material=AssetDatabase.LoadAssetAtPath<Material>(
        "Assets/Samples/XR Interaction Toolkit/3.7.0/AR Starter Assets/Materials/FeatheredPlaneMaterial.mat");
    if(!material || !material.shader || material.shader.name=="Hidden/InternalErrorShader")
        throw new InvalidOperationException("The original XR plane material is required.");
    var shape=GameObject.CreatePrimitive(PrimitiveType.Quad);
    shape.name="Printed plane";
    UnityEngine.Object.DestroyImmediate(shape.GetComponent<Collider>());
    trial.patch=shape.GetComponent<MeshFilter>();
    trial.plate=shape.GetComponent<MeshRenderer>();
    trial.plate.sharedMaterial=material;
    trial.plate.shadowCastingMode=UnityEngine.Rendering.ShadowCastingMode.Off;
    trial.plate.receiveShadows=false;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        scriptTarget = PolySpecs.Editor.ScriptTarget.Android, playerProfile = PolySpecs.Editor.PlayerProfile.Mobile,
        extension = Path.GetFullPath("Inputs/CalicoTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CALICO_PLAYER" },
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
