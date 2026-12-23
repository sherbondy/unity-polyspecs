using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Hoist/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Hoist project.");
var lastPath = last.path;
const string source = "Assets/HoistClient.unity";
const string client="Hoist";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    new GameObject("Main Camera").AddComponent<Camera>().tag = "MainCamera";
    var game=new GameObject("Client").AddComponent<HoistTrial>();
    ArticulationBody Part(string name,Transform parent,Vector3 p,float mass)
    {
        var go=new GameObject(name);
        go.transform.SetParent(parent,false);
        go.transform.localPosition=p;
        go.layer=19;
        var a=go.AddComponent<ArticulationBody>();
        a.mass=mass;
        a.linearDamping=0;a.angularDamping=0;a.jointFriction=0;
        a.anchorRotation=Quaternion.identity;
        a.centerOfMass=Vector3.zero;
        a.inertiaTensor=Vector3.one;
        a.inertiaTensorRotation=Quaternion.identity;
        return a;
    }
    var rail=Part("Rail",null,new Vector3(0,1.5f,3),3);
    rail.immovable=true;
    var carriage=Part("Carriage",rail.transform,new Vector3(-.75f,0,0),2);
    carriage.jointType=ArticulationJointType.PrismaticJoint;
    carriage.linearLockX=ArticulationDofLock.FreeMotion;
    carriage.linearLockY=carriage.linearLockZ=ArticulationDofLock.LockedMotion;
    var hook=Part("Hook",carriage.transform,new Vector3(0,-.625f,0),1);
    hook.jointType=ArticulationJointType.RevoluteJoint;
    hook.anchorPosition=new Vector3(0,.625f,0);
    hook.gameObject.AddComponent<SphereCollider>().radius=.18f;
    Physics.SyncTransforms();
    rail.sleepThreshold=0;
    game.rail=rail;
    game.carriage=carriage;
    game.hook=hook;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/HoistTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_HOIST_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
