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
var dir=Path.GetFullPath("Builds/Tests/joints-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.joints",includeAudio=false};
    var root=new GameObject("Isolated mechanisms");
    var bodies=new List<Rigidbody2D>();
    Rigidbody2D Body(string label,float x,float y=0,float g=0,float rotation=0){
        var go=new GameObject(label);
        go.transform.SetParent(root.transform);
        go.transform.SetPositionAndRotation(new Vector3(x,y,0),Quaternion.Euler(0,0,rotation));
        var b=go.AddComponent<Rigidbody2D>();b.gravityScale=g;
        go.AddComponent<BoxCollider2D>().size=new Vector2(.65f,.38f);
        bodies.Add(b);return b;
    }
    T Joint<T>(string name,float x,float g=0,float rotation=0) where T:Joint2D=>
        Body(name,x,0,g,rotation).gameObject.AddComponent<T>();
    JointMotor2D Motor(float speed)=>new JointMotor2D{motorSpeed=speed,maxMotorTorque=200};
    var hinge=Joint<HingeJoint2D>("Motor",0,0,30);
    var brace=hinge.gameObject.AddComponent<FixedJoint2D>();brace.enabled=false;
    var slider=Joint<SliderJoint2D>("Rail",4);
    slider.autoConfigureAngle=false;slider.angle=0;slider.autoConfigureConnectedAnchor=true;
    slider.motor=Motor(2);slider.useMotor=true;slider.useLimits=true;
    var distance=Joint<DistanceJoint2D>("Rod",8,1);
    distance.connectedAnchor=new Vector2(7,1);distance.autoConfigureDistance=false;distance.distance=Mathf.Sqrt(2);
    var rope=Joint<DistanceJoint2D>("Rope",12,1);
    rope.connectedAnchor=new Vector2(11,.5f);rope.autoConfigureDistance=false;rope.distance=1.5f;rope.maxDistanceOnly=true;
    var spring=Joint<SpringJoint2D>("Coil",16,1);
    spring.connectedAnchor=new Vector2(16,1);spring.autoConfigureDistance=false;spring.distance=.65f;
    spring.frequency=2.25f;spring.dampingRatio=.3f;
    var fixedJoint=Joint<FixedJoint2D>("Brace",20,1,22);
    fixedJoint.anchor=new Vector2(.25f,.08f);
    var friction=Joint<FrictionJoint2D>("Brake",24,1);
    friction.maxForce=2;friction.maxTorque=.05f;
    var pair=Joint<RelativeJoint2D>("Linkage",28,1);
    pair.autoConfigureOffset=false;pair.linearOffset=new Vector2(-28,.5f);pair.angularOffset=0;
    pair.correctionScale=.3f;pair.maxForce=50;pair.maxTorque=50;
    var target=Joint<TargetJoint2D>("Pointer",32);
    target.autoConfigureTarget=false;target.frequency=3;target.dampingRatio=.7f;target.maxForce=50;
    var wheel=Joint<WheelJoint2D>("Frame",36);
    var axle=Body("Axle",36,-1,1,-8);
    wheel.connectedBody=axle;wheel.motor=Motor(40);wheel.useMotor=true;
    var free=Joint<HingeJoint2D>("Free axle",40,1);
    free.useConnectedAnchor=false;free.useMotor=true;free.motor=Motor(85);
    var mover=Body("Impulse",44,0,0,15);
    mover.mass=2;
    var limited=Joint<HingeJoint2D>("Stops",48,0,30);
    limited.useLimits=true;limited.limits=new JointAngleLimits2D{min=-10,max=15};
    limited.useMotor=true;limited.motor=Motor(60);
    var lower=Joint<FixedJoint2D>("Lower",52,1);
    var upper=Body("Upper",52,1,0,15);
    lower.connectedBody=upper;
    var drop=Body("Contact",56,1,1);drop.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
    var floor=Body("Floor",56,-1);floor.bodyType=RigidbodyType2D.Static;
    floor.GetComponent<BoxCollider2D>().size=new Vector2(3,.3f);
    var probe=Body("Latch",60,0,1).gameObject.AddComponent<JointProbe>();
    probe.hinge=hinge;probe.brace=brace;probe.mover=mover;probe.slider=slider;probe.wheel=wheel;
    probe.rope=rope;probe.target=target;probe.trace=true;
    Physics2D.SyncTransforms();
    opts.extension=Path.GetFullPath("../Validation/Interop/JointTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required");
    SceneManager.MoveGameObjectToScene(root,preview);
    probe.trace=false;
    float[] State(Rigidbody2D b)=>new[]{b.position.x,b.position.y,b.rotation,b.linearVelocity.x,b.linearVelocity.y,b.angularVelocity};
    var rows=new List<object>();
    for(int i=0;i<100;i++){
        probe.Drive();
        if(!scene.Simulate(.02f))throw new Exception("No 2D physics step");
        rows.Add(new{step=i+1,poses=bodies.Select(State).ToArray(),hinge.jointAngle,hinge.jointSpeed,
            slider.jointTranslation,sliderSpeed=slider.jointSpeed,wheelAngle=wheel.jointAngle,
            motor=hinge.GetMotorTorque(.02f)});
    }
    var names=bodies.Select(b=>b.name).ToArray();
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,names,probe.checks,rows}));
    File.WriteAllText("Builds/latest-joints.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
