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
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/rigid-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
var pad=new PhysicsMaterial("Grip");var spring=new PhysicsMaterial("Spring");
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.rigid",includeAudio=false};
    opts.physics3D=PhysicsBackend3D.PhysX;
    opts.extension=Path.GetFullPath("../Validation/Interop/RigidTrace.js");
    var root=new GameObject("Body tests");
    var bodies=new List<Rigidbody>();
    GameObject Go(string name,float x,float y){
        var go=new GameObject(name);go.transform.SetParent(root.transform);
        go.transform.position=new Vector3(x,y,0);return go;
    }
    Rigidbody Body(string name,float x,float y,float mass=1,bool gravity=false){
        var b=Go(name,x,y).AddComponent<Rigidbody>();
        b.useGravity=gravity;b.mass=mass;b.maxAngularVelocity=12;
        bodies.Add(b);return b;
    }
    BoxCollider Box(GameObject go,float x,float y,float z){
        var c=go.AddComponent<BoxCollider>();c.size=new Vector3(x,y,z);return c;
    }
    SphereCollider Ball(Rigidbody b,float r){
        var c=b.gameObject.AddComponent<SphereCollider>();c.radius=r;return c;
    }
    pad.dynamicFriction=.37f;pad.staticFriction=.46f;pad.bounciness=0;
    spring.dynamicFriction=.1f;spring.staticFriction=.2f;spring.bounciness=.72f;
    spring.bounceCombine=PhysicsMaterialCombine.Maximum;
    var drift=Body("Damped drift",0,2,3);Ball(drift,.11f);drift.linearDamping=.3f;
    var impulse=Body("Impulse",4,1,1.6f);Ball(impulse,.1f);
    var lever=Body("Off centre",8,1,1.2f);Box(lever.gameObject,.3f,.2f,.18f).center=new Vector3(.09f,.02f,0);
    var locked=Body("Axis locks",12,1);Box(locked.gameObject,.3f,.3f,.2f);
    locked.constraints=RigidbodyConstraints.FreezeRotation|RigidbodyConstraints.FreezePositionZ|RigidbodyConstraints.FreezePositionX;
    var spin=Body("Angular damping",16,1);Box(spin.gameObject,.4f,.13f,.24f);
    spin.rotation=Quaternion.Euler(21,37,11);spin.angularDamping=.65f;
    var drop=Body("Drop",20,1.3f,1.5f,true);Ball(drop,.12f).sharedMaterial=pad;
    var sensor=Box(Go("Gate",20,.65f),1,.05f,1);sensor.isTrigger=true;
    Box(Go("Floor",20,-.05f),2,.1f,2).sharedMaterial=pad;
    var platform=Body("Platform",24,.4f);platform.isKinematic=true;
    Box(platform.gameObject,2,.12f,2).sharedMaterial=pad;
    Box(Body("Passenger",24,.74f,1,true).gameObject,.25f,.25f,.25f).sharedMaterial=pad;
    var impact=Body("Fast sphere",28,.6f);Ball(impact,.08f).sharedMaterial=pad;
    impact.collisionDetectionMode=CollisionDetectionMode.ContinuousDynamic;
    var wall=Box(Go("Thin obstacle",28.72f,.6f),.02f,1,1);wall.sharedMaterial=pad;
    var traveller=Body("Friction",32,.18f,2,true);Box(traveller.gameObject,.35f,.3f,.3f).sharedMaterial=pad;
    Box(Go("Track",32,-.05f),4,.1f,1).sharedMaterial=pad;
    Ball(Body("Rebound",36,1.4f,1,true),.1f).sharedMaterial=spring;
    Box(Go("Rebound floor",36,-.05f),2,.1f,2).sharedMaterial=pad;
    var compound=Body("Dumbbell",40,.9f,2,true);
    for(int i=-1;i<=1;i+=2){
        var child=Go("End "+i,40+i*.24f,.9f);child.transform.SetParent(compound.transform,true);
        child.AddComponent<SphereCollider>().radius=.14f;
    }
    Box(Go("Dumbbell floor",40,-.05f),2,.1f,2);
    var cap=Body("Capsule",44,1,1,true).gameObject.AddComponent<CapsuleCollider>();cap.radius=.15f;cap.height=.55f;
    Box(Go("Capsule floor",44,-.05f),2,.1f,2);
    var rotors=new Rigidbody[5];
    for(int i=0;i<rotors.Length;i++){
        var b=rotors[i]=Body("Rotated lock "+i,48+4*i,1,2);
        Box(b.gameObject,.5f,1f,2f);
        b.angularDamping=0;
        b.inertiaTensor=new Vector3(2,3,4);
        b.inertiaTensorRotation=Quaternion.Euler(0,0,90);
        b.constraints=RigidbodyConstraints.FreezeRotationX|RigidbodyConstraints.FreezePositionY;
    }
    rotors[4].transform.rotation=Quaternion.Euler(0,0,90);
    var probe=drop.gameObject.AddComponent<RigidProbe>();
    probe.rotors=rotors;
    probe.trace=true;probe.drop=drop;probe.sensor=sensor;probe.drift=drift;probe.impulse=impulse;
    probe.offCentre=lever;probe.locked=locked;probe.spin=spin;probe.platform=platform;
    probe.impact=impact;probe.wall=wall;probe.pad=pad;probe.traveller=traveller;
    Physics.SyncTransforms();
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene();
    if(!scene.IsValid()||scene==Physics.defaultPhysicsScene)throw new Exception("Expected a private 3D world");
    SceneManager.MoveGameObjectToScene(root,preview);Physics.SyncTransforms();
    float[] State(Rigidbody b){
        var p=b.position;var r=b.rotation;var v=b.linearVelocity;var w=b.angularVelocity;
        return new[]{p.x,p.y,p.z,r.x,r.y,r.z,r.w,v.x,v.y,v.z,w.x,w.y,w.z};
    }
    var names=bodies.Select(b=>b.name).ToArray();
    // Preserve the exact project step. Rounding it to 0.02f changes the
    // PhysX sleep counter and therefore the final pose of spring-driven bodies.
    float dt=Time.fixedDeltaTime;
    var rows=new List<object>();probe.trace=false;
    for(int i=0;i<120;i++){
        probe.Drive();
        scene.Simulate(dt);
        rows.Add(new{step=i+1,poses=bodies.Select(State).ToArray()});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,dt,names,probe.checks,rows}));
    File.WriteAllText("Builds/latest-rigid.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
    UnityEngine.Object.DestroyImmediate(pad);UnityEngine.Object.DestroyImmediate(spring);
}
