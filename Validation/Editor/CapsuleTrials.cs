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

var previous=SceneManager.GetActiveScene();
if(previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1||
   EditorApplication.isCompiling||EditorApplication.isPlaying)throw new Exception("Open one saved scene before testing.");
var restore=previous.path;
// Keep other gameplay colliders out of the controller's reference path.
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
var dir=Path.GetFullPath("Builds/Tests/capsules-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.capsules",includeAudio=false};
    void Box(string name,Vector3 center,Vector3 size){
        var box=new GameObject(name).AddComponent<BoxCollider>();
        box.transform.position=center;box.size=size;
    }
    Box("Floor",new Vector3(0,-.5f,0),new Vector3(100,1,100));
    Box("Wall",new Vector3(2,1,0),new Vector3(.04f,2,10));
    Box("Step",new Vector3(0,.1f,1),new Vector3(1,.2f,1));
    var pilot=new GameObject("Pilot");
    var probe=pilot.AddComponent<CapsuleProbe>();
    var c=probe.body=pilot.AddComponent<CharacterController>();
    c.radius=.3f;c.height=1.8f;c.center=new Vector3(0,.9f,0);
    c.skinWidth=.012f;c.stepOffset=.28f;c.slopeLimit=45;
    c.minMoveDistance=0;
    probe.motions=new[]{new Vector3(0,-.1f,0),new Vector3(0,-.01f,.62f),new Vector3(0,-.01f,.5f),
        new Vector3(9,-.1f,.8f),new Vector3(0,-6,0)};

    Physics.SyncTransforms();
    var trace=new System.Collections.Generic.List<object>();
    foreach(var delta in probe.motions){
        var hit=c.Move(delta);
        trace.Add(new{flags=(int)hit,c.isGrounded,p=new[]{c.transform.position.x,c.transform.position.y,c.transform.position.z}});
    }
    c.enabled=false;c.transform.position=Vector3.zero;c.enabled=true;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.Failed,report.issues};
    File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(trace,Formatting.Indented));
    File.WriteAllText("Builds/latest-capsules.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    EditorSceneManager.OpenScene(restore,OpenSceneMode.Single);

}
