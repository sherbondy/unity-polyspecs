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
    !Application.dataPath.EndsWith("/.work/Unity67/Ridgeline/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Ridgeline project.");
var lastPath = last.path;
const string source = "Assets/RidgelineClient.unity";
const string client="Ridgeline";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    const string gamePath="Assets/StarterAssets/ThirdPersonController/Scenes/Playground.unity";
    var scene=EditorSceneManager.OpenScene(gamePath, OpenSceneMode.Single);
    if (!(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset))
        throw new InvalidOperationException("Expected the sample URP profile.");
    var nodes=scene.GetRootGameObjects().SelectMany(n=>n.GetComponentsInChildren<Transform>(true)).ToArray();
    var missing=nodes.Where(n=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(n.gameObject)>0).ToArray();
    if (missing.Length>0)
        throw new InvalidOperationException("Missing scripts: "+string.Join(", ",missing.Take(8).Select(n=>n.name)));
    var game=nodes.Select(t=>t.GetComponent<StarterAssets.ThirdPersonController>()).Single(c=>c);
    var observer=new GameObject("Client");
    var trial=observer.AddComponent<RidgelineTrial>();
    var driver=observer.AddComponent<RidgelineInput>();
    trial.controls=driver;
    driver.player=game.GetComponent<StarterAssets.StarterAssetsInputs>();
    trial.game=game;
    trial.animator=game.GetComponent<Animator>();
    trial.motor=game.GetComponent<CharacterController>();
    trial.follow=nodes.Select(t=>t.GetComponent<Camera>()).Single(c=>c&&c.CompareTag("MainCamera"));
    if (!trial.animator || !trial.animator.isHuman || !trial.animator.runtimeAnimatorController ||
        !trial.motor || !driver.player || !game.CinemachineCameraTarget ||
        !game.GetComponent<UnityEngine.InputSystem.PlayerInput>() ||
        !trial.follow.GetComponent<Unity.Cinemachine.CinemachineBrain>())
        throw new InvalidOperationException("Expected the original actor, camera, animator and input controller.");
    var bones=new[] { HumanBodyBones.Hips, HumanBodyBones.Head, HumanBodyBones.LeftHand,
        HumanBodyBones.RightHand,HumanBodyBones.LeftFoot,HumanBodyBones.RightFoot,
        HumanBodyBones.LeftLowerLeg,HumanBodyBones.RightLowerLeg };
    trial.joints=bones.Select(b=>trial.animator.GetBoneTransform(b)).ToArray();
    if (trial.joints.Any(b=>!b)) throw new InvalidOperationException("Check the original humanoid avatar.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/RidgelineTrace.js"), apiUsageFrame = -1,
        managedPackages = new[] { "com.unity.cinemachine", "com.unity.splines" },
        gameView = true, displayAspect = 16f / 9f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_RIDGELINE_PLAYER" },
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
