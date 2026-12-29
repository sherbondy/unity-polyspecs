using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEditor.Animations;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Rewind/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Rewind project.");
var lastPath = last.path;
const string source = "Assets/RewindClient.unity";
const string client="Rewind";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
bool ownsRig = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<RewindTrial>();
    const string root = "Assets/RewindRig";
    if (AssetDatabase.IsValidFolder(root)) throw new InvalidOperationException("Use an isolated test project.");
    AssetDatabase.CreateFolder("Assets", "RewindRig");
    ownsRig = true;
    var chain = new GameObject("Arm");
    trial.motor = chain.AddComponent<Animator>();
    trial.spindle = new GameObject("Spindle").transform;
    trial.spindle.SetParent(chain.transform, false);
    trial.bulb = trial.spindle.gameObject.AddComponent<Light>();
    trial.bulb.type = LightType.Point;
    var paddle = GameObject.CreatePrimitive(PrimitiveType.Cube);
    paddle.transform.SetParent(trial.spindle, false);
    paddle.transform.localPosition = Vector3.up;
    paddle.transform.localScale = new Vector3(.5f,1.8f,.3f);
    var controller = AnimatorController.CreateAnimatorControllerAtPath(root + "/Rewind.controller");
    controller.AddParameter("Reach", AnimatorControllerParameterType.Float);
    var machine = controller.layers[0].stateMachine;
    foreach (string label in new[] {"Swing","Return"}) {
        var clip = new AnimationClip { name=label, frameRate=60 };
        float sign = label == "Swing" ? 1f : -1f;
        void Curve(Type owner,string name,float start,float stop) =>
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Spindle",owner,name),AnimationCurve.Linear(0,start,1,stop));
        Curve(typeof(Transform),"m_LocalPosition.x",0,sign*2);
        Curve(typeof(Transform),"m_LocalPosition.y",.25f,1);
        Curve(typeof(Transform),"m_LocalPosition.z",1,2);
        Curve(typeof(Transform),"m_LocalScale.x",1,1.5f);
        Curve(typeof(Transform),"m_LocalScale.y",1,1);
        Curve(typeof(Transform),"m_LocalScale.z",1,1);
        Curve(typeof(Transform),"localEulerAnglesRaw.z",0,sign*60);
        Curve(typeof(Light),"m_Intensity",.5f,2);
        clip.wrapMode = WrapMode.ClampForever;
        AssetDatabase.CreateAsset(clip,root+"/"+label+".anim");
        var state=machine.AddState(label);
        state.motion=clip;
        if(label=="Swing")machine.defaultState=state;
    }
    EditorUtility.SetDirty(controller);
    AssetDatabase.SaveAssets();
    trial.motor.runtimeAnimatorController=controller;
    trial.motor.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    camera.transform.position = new Vector3(0,1.5f,-4);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/RewindTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_REWIND_PLAYER" },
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
    if (ownsRig && !AssetDatabase.DeleteAsset("Assets/RewindRig")) throw new InvalidOperationException("Rig could not be retired.");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
