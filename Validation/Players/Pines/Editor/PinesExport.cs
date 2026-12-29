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
    !Application.dataPath.EndsWith("/.work/Unity67/Pines/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Pines project.");
var lastPath = last.path;
const string source = "Assets/PinesClient.unity";
const string client="Pines";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    const string gamePath="Assets/Scenes/SampleScene.unity";
    var scene=EditorSceneManager.OpenScene(gamePath, OpenSceneMode.Single);
    if (!(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset))
        throw new InvalidOperationException("Expected the sample URP profile.");
    var nodes=scene.GetRootGameObjects().SelectMany(n=>n.GetComponentsInChildren<Transform>(true)).ToArray();
    var missing=nodes.Where(n=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(n.gameObject)>0).ToArray();
    if (missing.Length>0)
        throw new InvalidOperationException("Missing scripts: "+string.Join(", ",missing.Take(8).Select(n=>n.name)));
    var actor=nodes.Select(t=>t.GetComponent<Platformer.Mechanics.PlayerController>()).Single(c=>c&&c.isActiveAndEnabled);
    var clientObject=new GameObject("Client");
    var trial=clientObject.AddComponent<PinesTrial>();
    trial.player=actor;
    trial.enemyCollider=nodes.Select(t=>t.GetComponent<CapsuleCollider2D>())
        .Where(c=>c&&c.enabled&&c.gameObject.activeInHierarchy&&c.GetComponent<Platformer.Mechanics.EnemyController>())
        .OrderBy(c=>c.transform.position.x).First();
    trial.photo=actor.GetComponent<SpriteRenderer>();
    trial.motor=actor.GetComponent<Rigidbody2D>();
    trial.anim=actor.GetComponent<Animator>();
    trial.game=nodes.Select(t=>t.GetComponent<Platformer.Mechanics.GameController>()).Single(c=>c);
    trial.tokens=nodes.Select(t=>t.GetComponent<Platformer.Mechanics.TokenInstance>()).Where(t=>t).ToArray();
    trial.follow=nodes.Select(t=>t.GetComponent<Camera>()).Single(c=>c&&c.CompareTag("MainCamera"));
    if (!trial.photo || !trial.motor || !trial.anim || !trial.anim.runtimeAnimatorController ||
        !trial.follow.GetComponent<Unity.Cinemachine.CinemachineBrain>() || trial.game.model.player!=actor ||
        trial.tokens.Length!=100 || !UnityEngine.InputSystem.InputSystem.actions)
        throw new InvalidOperationException("Check the original player, camera, input asset and tokens.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/PinesTrace.js"), apiUsageFrame = -1,
        managedPackages = new[] { "com.unity.cinemachine", "com.unity.splines" },
        gameView = true, displayAspect = 4f / 3f, physics2D = PolySpecs.Editor.PhysicsBackend2D.Accelerated
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_PINES_PLAYER" },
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
