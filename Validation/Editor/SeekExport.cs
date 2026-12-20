using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var before=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||before.isDirty||SceneManager.sceneCount!=1||
    Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="Streams"||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean private Streams project.");
var prior=before.path;
bool lens=File.Exists("Inputs/seek-case.txt");
var dir=lens?File.ReadAllText("Inputs/seek-case.txt").Trim():Path.GetFullPath("Builds/SeekCase-"+Guid.NewGuid().ToString("N"));
if(Path.GetDirectoryName(dir)!=Path.GetFullPath("Builds")||!System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(dir),"^SeekCase-[a-f0-9]{32}$")||
    lens!=Directory.Exists(dir))throw new InvalidOperationException("Unexpected capture directory.");
var paths=Enumerable.Range(1,4).Select(i=>"Assets/StreamCases/Step"+i+"_Measured.unity").ToArray();
if(paths.Any(File.Exists))throw new InvalidOperationException("Remove existing measurement scenes first.");
var rows=new System.Collections.Generic.List<object>();
int player=-1;
try{
    Directory.CreateDirectory(dir);
    for(int i=1;i<=4;i++){
        string asset=Directory.GetFiles("Assets/JobsSource/Step"+i,"*.unity").Single();
        var scene=EditorSceneManager.OpenScene(asset,OpenSceneMode.Single);
        var missing=scene.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<Transform>(true)).Sum(t=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject));
        if(missing!=0)throw new Exception("Scene "+i+" contains "+missing+" missing scripts.");
        var root=GameObject.Find("Spawner");
        var spawner=root.GetComponents<MonoBehaviour>().Single(b=>b.GetType().Name=="Spawner");
        var values=new SerializedObject(spawner);
        var seekers=values.FindProperty("NumSeekers");
        var targets=values.FindProperty("NumTargets");
        var bounds=values.FindProperty("Bounds");
        var size=new[]{0,1000,1000,5000,10000}[i];
        if(seekers.intValue!=size||targets.intValue!=size||bounds.vector2Value!=new Vector2(500,500)||
            !values.FindProperty("SeekerPrefab").objectReferenceValue||!values.FindProperty("TargetPrefab").objectReferenceValue)
            throw new Exception("Unexpected source settings at Step "+i);
        seekers.intValue=20;targets.intValue=36;
        bounds.vector2Value=new Vector2(84,70);
        values.ApplyModifiedPropertiesWithoutUndo();
        if(!EditorSceneManager.SaveScene(scene,paths[i-1]))throw new Exception("Cannot save Step "+i);
        if(!lens)continue;
        var output=Path.Combine(dir,"Step"+i);
        if(Directory.Exists(output))throw new InvalidOperationException("Each Lens requires a fresh output folder.");
        var report=PolySpecs.Editor.LensBuild.Build(output,new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,displayAspect=16f/9f,
            packageId="dev.polyspecs.tests.seek"+i,apiUsageFrame=-1,
            extension=Path.Combine(dir,"Step"+i+".js")
        });
        if(report.accepted&&report.signatureVerified&&!scene.isDirty)File.WriteAllText("Builds/latest-seek"+i+".txt",output);
        rows.Add(new{i,report.accepted,report.signatureVerified,report.packageBytes,report.objects,report.methods,
            errors=report.issues.Where(z=>z.severity=="error").GroupBy(z=>z.code).Select(g=>new{g.Key,count=g.Count(),first=g.First()}).Take(3)});
    }
    if(!lens){
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=paths,locationPathName=Path.Combine(dir,"Seek.app"),target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
    }
    return new{dir,player,rows};
}finally{
    if(string.IsNullOrEmpty(prior))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(prior,OpenSceneMode.Single);
    foreach(var file in paths)
        if(File.Exists(file)&&!AssetDatabase.DeleteAsset(file))throw new InvalidOperationException("Cannot remove "+file);
}
