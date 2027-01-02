using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Easel/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Easel project.");
var lastPath = last.path;
const string source = "Assets/EaselClient.unity";
const string client="Easel";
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
    var trial = new GameObject("Client").AddComponent<EaselTrial>();
    trial.key=new GameObject("Rig").AddComponent<Light>();
    trial.key.transform.SetParent(trial.transform,false);
    trial.key.intensity=.4f;
    const string asset="Assets/Easel.anim";
    var clip=AssetDatabase.LoadAssetAtPath<AnimationClip>(asset);
    if(!clip){
        clip=new AnimationClip { name="Lighting" };
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Rig",typeof(Light),"m_Intensity"),AnimationCurve.Linear(0,0,1,1));
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(EaselTrial),"exposure"),AnimationCurve.Linear(0,1,1,0));
        AssetDatabase.CreateAsset(clip,asset);
        AssetDatabase.SaveAssets();
    }
    trial.gameObject.AddComponent<Animator>();
    trial.clip=clip;
    const string legacyPath="Assets/EaselLegacy.anim";
    var legacy=AssetDatabase.LoadAssetAtPath<AnimationClip>(legacyPath);
    if(!legacy){
        legacy=new AnimationClip { name="LightingLegacy", legacy=true };
        legacy.SetCurve("Rig",typeof(Light),"m_Intensity",AnimationCurve.Linear(0,1,1,2));
        AssetDatabase.CreateAsset(legacy,legacyPath);
        AssetDatabase.SaveAssets();
    }
    trial.legacy=legacy;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/EaselTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_EASEL_PLAYER" },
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
