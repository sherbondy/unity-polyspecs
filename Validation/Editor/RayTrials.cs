using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/rays-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.rays",includeAudio=false};
    var manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    var ground=new GameObject("Ground");ground.layer=28;
    ground.transform.position=new Vector3(0,-.1f,0);
    ground.AddComponent<BoxCollider>().size=new Vector3(30,.2f,30);
    ground.AddComponent<XRSimpleInteractable>().interactionManager=manager;
    var reference=new GameObject("Reference").transform;
    var source=new GameObject("Hand ray");
    var ray=RayProbe.Make(source,reference);ray.interactionManager=manager;
    var probe=new GameObject("Arc comparison").AddComponent<RayProbe>();probe.ray=ray;probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/RayTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.Copy("Builds/Tests/ray-reference.json",dir+"/reference.json");
    File.WriteAllText("Builds/latest-rays.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
