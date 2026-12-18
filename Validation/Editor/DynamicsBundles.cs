// Keep the upstream inputs and output packages in the reviewed private lab.
// Eight scenes per file keeps each Simulator trace within one log window.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;

var lab=Path.GetDirectoryName(Application.dataPath).Replace('\\','/');
var validation=lab.EndsWith("/.work/Unity67/Dynamics")?"../../../Validation/":"../../Validation/";
if(!Application.isBatchMode||Application.isPlaying||!(lab.EndsWith("/.work/Dynamics")||lab.EndsWith("/.work/Unity67/Dynamics"))||
    File.ReadAllText("AgentScripts/source-pin.txt")!=(string)JObject.Parse(File.ReadAllText(validation+"projects.lock.json"))["Unity-Technologies/PhysicsExamples2D"]||
    Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Length!=48)
    throw new Exception("Use the private physics script lab.");
var files=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .OrderBy(path=>path,StringComparer.Ordinal).ToArray();
if(files.Length!=94)throw new Exception("Unexpected scene list");
var dir=Path.GetFullPath("Builds/Dynamics-"+Guid.NewGuid().ToString("N"));
var previous=SceneManager.GetActiveScene();
var batches=new JArray();
Directory.CreateDirectory(dir);
File.WriteAllText("Builds/latest-series.txt",dir);
var requested=File.Exists("AgentScripts/packs.txt")?File.ReadAllText("AgentScripts/packs.txt").Split(',').Where(s=>!string.IsNullOrWhiteSpace(s)).Select(int.Parse).ToArray():Array.Empty<int>();
for(int i=0;i<files.Length;i+=8){
    int index=1+i/8;
    if(requested.Length>0&&!requested.Contains(index))continue;
    string id="physics-"+index.ToString("00");
    var initial=EditorSceneManager.OpenScene(files[i],OpenSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(initial);
        Physics2D.SyncTransforms();
        var options=new PolySpecs.Editor.BuildOptions{
            native=true,includeAudio=false,displayAspect=16f/9f,recordFrameIntervals=true,
            physics2D=PolySpecs.Editor.PhysicsBackend2D.Accelerated,
            packageId="dev.polyspecs.dynamics"+index,
            additionalScenes=files.Skip(i+1).Take(7).ToArray(),
            extension=Path.GetFullPath("AgentScripts/DynamicsTrace.js")
        };
        var report=LensBuild.Build(Path.Combine(dir,id),options);
        var row=new JObject{{"label",id},{"start",i},{"scenes",options.additionalScenes.Length+1},
            {"objects",report.objects},{"methods",report.methods},{"accepted",report.accepted},
            {"bytes",report.packageBytes},{"signature",report.signatureVerified}};
        if(report.Failed)row["errors"]=new JArray(report.issues.Where(r=>r.severity=="error").Select(x=>x.code+" "+x.message));
        batches.Add(row);
        File.WriteAllText(dir+"/batches.json",batches.ToString(Formatting.None));
    }finally{
        SceneManager.SetActiveScene(previous);
        EditorSceneManager.CloseScene(initial,true);
    }
}
return new{dir,count=batches.Count,failed=batches.Where(row=>!(bool)row["accepted"]).ToArray()};
