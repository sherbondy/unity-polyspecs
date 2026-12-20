using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Stations/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Expected a clean private test project.");
var path=previous.path;
var root="Assets/XRI_Examples/Scenes/";
var cases=new[]{"01","02","03","04","08","09","main"};
var names=File.ReadAllText("Inputs/Stations.txt").Trim().Split(' ');
if(!names.All(cases.Contains)||names.Distinct().Count()!=names.Length)throw new ArgumentException("Unknown scene");
var dir=Path.GetFullPath("Builds/Stations-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var rows=new List<object>();
try{
    foreach(var key in names){
        var source=Directory.GetFiles(root,key=="main"?"XRI_Examples_Main.unity":"Station_"+key+"_*.unity").Single();
        var raw=File.ReadAllBytes(source);
        var opened=EditorSceneManager.OpenScene(source,OpenSceneMode.Single);
        var missing=opened.GetRootGameObjects().SelectMany(go=>go.GetComponentsInChildren<Component>(true)).Count(c=>!c);
        if(missing!=0)throw new InvalidOperationException("Missing scripts in "+source);
        var options=new BuildOptions{
            mode=BuildMode.Standalone,includeAudio=true,textureLimit=1024,
            packageId="dev.polyspecs.stations.s"+key
        };
        string trace=Path.GetFullPath("Inputs/Station"+key+".js");
        if(File.Exists(trace)){
            options.extension=trace;
            options.apiUsageFrame=-1;
        }
        // Put the tracked rig at the exercise. The original scene files,
        // physics layout, interaction layers and all game objects stay intact.
        var camera=opened.GetRootGameObjects().SelectMany(go=>go.GetComponentsInChildren<Camera>())
            .Single(c=>c.CompareTag("MainCamera"));
        var rig=camera.transform.root;
        var start=rig.position;
        var heading=rig.rotation;
        var stance=key switch {
            "01"=>new Vector3(2.59f,-90,-1.608f),
            "02"=>new Vector3(2.48f,-90,-1.74f),
            "03"=>new Vector3(-2.715f,-60,.215f),
            "04"=>new Vector3(-.9f,-90,.3f),
            "08"=>new Vector3(-.58f,-90,.49f),
            "09"=>new Vector3(-1.218f,-90,-.274f),
            _=>throw new ArgumentException("No starting point for "+key)
        };
        // The desk, board and machines are full room scale. Place the
        // control surface within reach while preserving all relative poses.
        var volume=rig.gameObject.AddComponent<PolySpecs.PolyVolume>();
        volume.alignCamera=true;
        volume.centimetersPerUnit=key switch {
            "01"=>48,"02"=>45,"03"=>51,"04"=>49,"08"=>54,"09"=>63,
            _=>throw new ArgumentException("No scale for "+key)
        };
        volume.textureLimit=options.textureLimit;
        rig.SetPositionAndRotation(new Vector3(stance.x,start.y+(key=="04"?-.136f:key=="03" ? .18f:0),stance.z),Quaternion.Euler(0,stance.y,0));
        PolySpecs.Editor.BuildReport report;
        try{report=LensBuild.Build(dir+"/"+key,options);}
        finally{
            rig.SetPositionAndRotation(start,heading);
            UnityEngine.Object.DestroyImmediate(volume);
        }
        if(!raw.SequenceEqual(File.ReadAllBytes(source)))throw new InvalidOperationException("Original scene changed. Stop testing.");
        if(File.Exists(trace)&&report.accepted&&report.signatureVerified)
            File.WriteAllText("Builds/latest-station"+key+".txt",dir+"/"+key);
        rows.Add(new{key,report.accepted,report.signatureVerified,report.packageBytes,report.objects,report.methods,report.textureLimit,
            warnings=report.issues.Count(v=>v.severity=="warning"),
            errors=report.issues.Where(v=>v.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)});
        File.WriteAllText(dir+"/runs.json",JsonConvert.SerializeObject(rows,Formatting.Indented));
    }
    return new{dir,all=rows.Count};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
}
