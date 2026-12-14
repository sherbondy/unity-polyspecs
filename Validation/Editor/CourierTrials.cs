using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor.SceneManagement;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;
using PathCreation;
using PathCreation.Examples;
using PolySpecs.Lab;
using PolySpecs.Editor;

var old=SceneManager.GetActiveScene();
var task=File.Exists("Builds/motion-task.txt")?File.ReadAllText("Builds/motion-task.txt").Trim():"analyze";
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||old.isDirty)
    throw new InvalidOperationException("Use a clean private SampleLab scene.");
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/MotionTrial-"+Guid.NewGuid().ToString("N"));
try{
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*1.6f;
    Transform Marker(string name,Vector3 pos,Vector3 size,Transform parent=null){
        var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name=name;
        UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        if(parent)go.transform.SetParent(parent,false);
        go.transform.localPosition=pos;go.transform.localScale=size;
        return go.transform;
    }
    var root=new GameObject("Loop");
    var creator=root.AddComponent<PathCreator>();
    creator.InitializeEditorData(false);
    var curve=root.AddComponent<GeneratePathExample>();
    curve.closedLoop=true;
    Vector3[] knots={new Vector3(-.48f,.31f,.02f),new Vector3(-.21f,.57f,.09f),
        new Vector3(.23f,.50f,.17f),new Vector3(.51f,.29f,.04f),
        new Vector3(.29f,.12f,-.06f),new Vector3(-.18f,.13f,-.11f)};
    curve.waypoints=knots.Select((p,i)=>Marker("Knot "+i,p,.02f*Vector3.one)).ToArray();
    var moving=Marker("Courier",knots[0],new Vector3(.044f,.044f,.122f));
    var follow=moving.gameObject.AddComponent<PathFollower>();
    follow.pathCreator=creator;
    follow.endOfPathInstruction=EndOfPathInstruction.Loop;
    follow.speed=.93f;

    var floor=new GameObject("Track");
    floor.layer=8;floor.transform.position=new Vector3(0,-.57f,0);
    floor.AddComponent<BoxCollider2D>().size=new Vector2(1.68f,.1f);
    Marker("Deck",Vector3.zero,new Vector3(1.68f,.095f,.13f),floor.transform);
    var hero=new GameObject("Runner");
    hero.transform.position=new Vector3(-.21f,-.42f,0);
    var rb=hero.AddComponent<Rigidbody2D>();rb.freezeRotation=true;rb.gravityScale=.9f;
    hero.AddComponent<BoxCollider2D>().size=new Vector2(.12f,.16f);
    Marker("Body",Vector3.zero,new Vector3(.12f,.16f,.1f),hero.transform);
    Marker("Nose",new Vector3(.07f,.016f,0f),new Vector3(.055f,.04f,.09f),hero.transform);
    Transform Sensor(string name,float y){
        var t=new GameObject(name).transform;
        t.SetParent(hero.transform,false);t.localPosition=Vector3.up*y;
        return t;
    }
    var controller=hero.AddComponent<CharacterController2D>();
    void Assign(string name,object value)=>controller.GetType().GetField(name,
        BindingFlags.NonPublic|BindingFlags.Instance).SetValue(controller,value);
    Assign("m_JumpForce",119f);Assign("m_AirControl",true);
    Assign("m_WhatIsGround",(LayerMask)(1<<8));
    Assign("m_GroundCheck",Sensor("Foot",-.08f));
    Assign("m_CeilingCheck",Sensor("Head",.20f));
    var input=new GameObject("Motion input").AddComponent<MotionInput>();
    input.player=controller;input.pathObject=moving;
    controller.OnLandEvent=new UnityEvent();
    controller.OnCrouchEvent=new CharacterController2D.BoolEvent();
    UnityEventTools.AddPersistentListener(controller.OnLandEvent,input.Land);
    UnityEventTools.AddPersistentListener<bool>(controller.OnCrouchEvent,input.Crouch);

    if(task=="scene"){
        if(string.IsNullOrEmpty(old.path)||SceneManager.sceneCount!=2)
            throw new InvalidOperationException("Use a saved starting scene.");
        input.gameObject.AddComponent<MotionRecording>().input=input;
        var scene="Assets/MotionLab/Record-"+Guid.NewGuid().ToString("N")+".unity";
        if(!EditorSceneManager.SaveScene(trial,scene))throw new IOException("Cannot save the test scene.");
        File.WriteAllText("Builds/latest-motion-scene.txt",scene);
        File.WriteAllText("Builds/latest-motion-return.txt",old.path);
        return new{scene};
    }
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.lab.motion",includeAudio=false};
    if(task=="build"){
        var state=File.ReadAllText("Builds/motion-reference.json");
        options.extension=Path.GetFullPath("Builds/motion-trace.js");
        File.WriteAllText(options.extension,"const motionReference="+state+";\n"+File.ReadAllText("Inputs/CourierTrace.js"));
        var build=LensBuild.Build(dir,options);
        if(!build.accepted||!build.signatureVerified)return new{dir,build.Failed,build.issues};
        File.WriteAllText(dir+"/reference.json",state);
        File.WriteAllText("Builds/latest-motion.txt",dir);
        return new{dir,build.methods,build.packageBytes,build.issues};
    }
    var result=LensBuild.Analyze(options);
    return new{result.Failed,result.methods,issues=result.issues.GroupBy(i=>i.message)
        .Select(g=>new{g.First().code,message=g.Key}).Take(25).ToArray()};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
