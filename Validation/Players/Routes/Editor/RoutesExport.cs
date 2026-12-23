using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Routes/Assets",StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the clean, private Routes project.");
var lastPath=last.path;
var names=new[] {"1_multiple_agent_sizes","2_drop_plank","3_free_orientation","4_sliding_window_infinite","5_sliding_window_terrain","6_modify_mesh","7_dungeon","8_heightmesh","9_agent_cornering_control"};
var labels=new[] {"gatewidth","deckdrop","bankturn","endlesspath","islandpath","sculptpath","tilemaze","stairpath","cornerpace"};
int sample=int.Parse(File.ReadAllText("Inputs/scene.txt"));
string label=labels[sample-1];
var dir=Path.GetFullPath("Builds/"+label+"-"+Guid.NewGuid().ToString("N"));
var source="Assets/RoutesClient"+sample+".unity";
var original="Assets/RoutesSamples/Scenes/"+names[sample-1]+".unity";
if (Directory.Exists(dir)||File.Exists(source)||!File.Exists(original)) throw new InvalidOperationException("Check original and output paths.");
Directory.CreateDirectory(dir);
bool saved=false;
try
{
    var scene=EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
    // The package normally creates both sizes in its edit-mode Start callback.
    // Run that setup in the isolated project. Never write to a developer scene.
    var init=GameObject.Find("Navigation Sample Initializer");
    if (init)
    {
        init.SendMessage("Start",SendMessageOptions.RequireReceiver);
        if(init) throw new InvalidOperationException("The sample initializer did not finish.");
    }
    if(NavMesh.GetSettingsByID(1).agentTypeID!=1||NavMesh.GetSettingsByID(2).agentTypeID!=2)
        throw new InvalidOperationException("The sample agent types are missing.");
    var trial=new GameObject("Observer").AddComponent<RoutesTrial>();
    trial.sample=sample;
    trial.label=label;
    trial.agents=UnityEngine.Object.FindObjectsByType<NavMeshAgent>(FindObjectsSortMode.None)
        .OrderBy(a=>a.name,StringComparer.Ordinal).ToArray();
    var count=trial.agents.Length;
    if(count!=(sample==1||sample==8?2:sample==6?6:1))
        throw new InvalidOperationException("Unexpected agent count.");
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved) throw new InvalidOperationException("Could not save the temporary trial.");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions {
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests."+label,
        extension=Path.GetFullPath("Inputs/RoutesTrace.js"),apiUsageFrame=-1,
        physics3D=PolySpecs.Editor.PhysicsBackend3D.PhysX
    });
    if (!report.accepted||!report.signatureVerified)
        return new {dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(8).ToArray()};
    var build=BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes=new[] {source}, locationPathName=dir+"/Routes.app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[] {"POLYSPECS_ROUTES_PLAYER"},options=UnityEditor.BuildOptions.StrictMode
    });
    if(build.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Failed to build Routes.");
    File.WriteAllText("Builds/latest-"+label+".txt",dir);
    return new {dir, label, count, report.methods, report.packageBytes,report.accepted,report.signatureVerified,report.sha256,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}
finally
{
    if(string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Could not remove the temporary observer scene.");
}
