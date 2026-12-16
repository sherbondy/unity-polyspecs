// Import TriggerLane.cs in an isolated batch project and put LaneTrace.js in AgentScripts.
using System;
using System.IO;
using System.Linq;
using PolySpecs.Editor;
using PolySpecs.Measurements;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||
    string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use one clean, saved scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    TriggerLane.Populate(new GameObject("Lanes").transform);
    var results=new System.Collections.Generic.List<object>();
    foreach(var solver in new[]{PhysicsBackend3D.PhysX,PhysicsBackend3D.Compact}){
        var key="lanes-"+solver.ToString().ToLowerInvariant();
        var dir=Path.GetFullPath("Builds/"+key+"-"+Guid.NewGuid().ToString("N"));
        var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests."+key.Replace("-", "."),
            includeBuildScenes=false,apiUsageFrame=52,physics3D=solver,
            extension=Path.GetFullPath("AgentScripts/LaneTrace.js")};
        var r=LensBuild.Build(dir,opts);
        if(r.accepted&&r.signatureVerified)File.WriteAllText("Builds/latest-"+key+".txt",dir);
        results.Add(new{key,r.accepted,r.signatureVerified,r.methods,r.packageBytes,r.objects,
            errors=r.issues.Where(i=>i.severity=="error").Select(i=>i.code+" "+i.message).Distinct().Take(4).ToArray()});
    }
    return results;
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
