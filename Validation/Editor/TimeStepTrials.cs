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
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/substep-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.substep",includeAudio=false};
    var root=new GameObject("Fixed vs variable");
    var probe=root.AddComponent<TimeStepProbe>();
    GameObject Part(string label,float y){
        var o=new GameObject(label);o.transform.SetParent(root.transform);o.transform.position=new Vector3(0,y,0);
        return o;
    }
    Rigidbody2D Body(string label,float y){
        var o=Part(label,y);
        o.AddComponent<BoxCollider2D>();
        var b=o.AddComponent<Rigidbody2D>();b.gravityScale=0;
        return b;
    }
    probe.weight=Body("Weight",0);probe.weight.gravityScale=1;
    probe.motor=Body("Motor",3);
    probe.slider=Body("Slider",6);
    probe.resting=Body("Resting",9);
    probe.mount=Part("Mount",12);
    Physics2D.SyncTransforms();
    probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/TimeStepTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    SceneManager.MoveGameObjectToScene(root,preview);
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required");
    var mode=Physics2D.simulationMode;bool on=Physics2D.useSubStepping,contacts=Physics2D.useSubStepContacts;
    float rate=Physics2D.minSubStepFPS,linear=Physics2D.maxTranslationSpeed,rotation=Physics2D.maxRotationSpeed;
    int max=Physics2D.maxSubStepCount;
    var rows=new JArray();
    var m=probe.motor;var w=probe.weight;var s=probe.slider;
    try{
        foreach(var timing in new[]{SimulationMode2D.FixedUpdate,SimulationMode2D.Script,SimulationMode2D.Update})
        foreach(float fps in new[]{30,50,75})
        foreach(float delta in new[]{.012f,.02f,.025f,.039f,.04f,.045f,.08f,.165f,.01f}){
            Physics2D.simulationMode=timing;Physics2D.useSubStepping=true;
            Physics2D.minSubStepFPS=fps;Physics2D.maxSubStepCount=3;
            w.position=Vector2.zero;w.linearVelocity=Vector2.zero;
            m.position=new Vector2(0,3);m.linearVelocity=Vector2.zero;m.AddForce(Vector2.right*10);
            s.position=new Vector2(0,6);s.rotation=0;
            s.MovePosition(new Vector2(1,6));s.MoveRotation(45);
            if(!scene.Simulate(delta))throw new Exception("Simulation failed");
            rows.Add(new JArray((int)timing,fps,delta,scene.subStepCount,scene.subStepLostTime,
                w.position.y,w.linearVelocity.y,m.position.x,m.linearVelocity.x,s.position.x,s.rotation));
        }
        Physics2D.useSubStepping=false;Physics2D.maxTranslationSpeed=.25f;Physics2D.maxRotationSpeed=12;
        m.position=new Vector2(0,3);m.linearVelocityX=30;m.angularVelocity=1000;
        scene.Simulate(.02f);
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{rows,linear=m.position.x,angular=m.rotation}));
    }finally{
        Physics2D.simulationMode=mode;Physics2D.useSubStepping=on;Physics2D.useSubStepContacts=contacts;
        Physics2D.minSubStepFPS=rate;Physics2D.maxSubStepCount=max;
        Physics2D.maxTranslationSpeed=linear;Physics2D.maxRotationSpeed=rotation;
    }
    File.WriteAllText("Builds/latest-substep.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
