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
var dir=Path.GetFullPath("Builds/Tests/hinges-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.hinges",includeAudio=false};
    opts.extension=Path.GetFullPath("../Validation/Interop/HingeTrace.js");
    var root=new GameObject("Connections");
    var bodies=new List<Rigidbody>();
    Rigidbody Body(string name,float x,bool gravity=false){
        var go=new GameObject(name);go.transform.SetParent(root.transform);go.transform.position=new Vector3(x,1,0);
        var b=go.AddComponent<Rigidbody>();b.useGravity=gravity;
        b.maxAngularVelocity=12;
        var shape=go.AddComponent<BoxCollider>();shape.size=new Vector3(.28f,.38f,.23f);
        bodies.Add(b);return b;
    }
    var left=Body("Primary",0);
    left.mass=1.4f;
    var right=Body("Weld",.65f,true);right.transform.rotation=Quaternion.Euler(0,20,12);
    var weld=right.gameObject.AddComponent<FixedJoint>();weld.connectedBody=left;
    var pendulum=Body("Pendulum",4,true);
    pendulum.transform.localScale=new Vector3(.8f,1.4f,1);
    var pin=pendulum.gameObject.AddComponent<HingeJoint>();
    pin.axis=Vector3.forward;pin.anchor=Vector3.up*.45f;
    var rotor=Body("Motor",8).gameObject.AddComponent<HingeJoint>();
    rotor.axis=Vector3.up;rotor.motor=new JointMotor{targetVelocity=90,force=.15f};rotor.useMotor=true;
    var stop=Body("Stop",12).gameObject.AddComponent<HingeJoint>();
    stop.limits=new JointLimits{min=-12,max=50,bounciness=.15f,bounceMinVelocity=.3f,contactDistance=1};
    stop.useLimits=true;
    var servo=Body("Angular spring",16).gameObject.AddComponent<HingeJoint>();
    servo.spring=new JointSpring{spring=.48f,damper=.11f,targetPosition=35};
    servo.useSpring=true;
    var tether=Body("Tether",20,true).gameObject.AddComponent<SpringJoint>();
    tether.spring=34;tether.damper=2;tether.minDistance=.1f;tether.maxDistance=.36f;tether.tolerance=.01f;
    var chain=Body("World spring",24).gameObject.AddComponent<SpringJoint>();
    chain.autoConfigureConnectedAnchor=false;chain.connectedAnchor=new Vector3(24,1.5f,0);
    chain.spring=24;chain.damper=2;chain.tolerance=.001f;
    var ball=Body("Ball and socket",28).gameObject.AddComponent<CharacterJoint>();
    ball.swing1Limit=new SoftJointLimit{limit=32};ball.swing2Limit=new SoftJointLimit{limit=48};
    ConfigurableJoint Rail(string name,float x){
        var j=Body(name,x,true).gameObject.AddComponent<ConfigurableJoint>();
        j.yMotion=j.zMotion=j.angularXMotion=j.angularYMotion=j.angularZMotion=ConfigurableJointMotion.Locked;
        j.targetPosition=new Vector3(-.35f,0,0);
        j.xDrive=new JointDrive{positionSpring=28,positionDamper=6,maximumForce=12};
        return j;
    }
    var rail=Rail("Rail",32);
    var inverse=Rail("Swap",36);inverse.swapBodies=true;
    var slide=Rail("Distance limit",40);slide.xMotion=ConfigurableJointMotion.Limited;
    slide.linearLimit=new SoftJointLimit{limit=.14f,contactDistance=.0025f};
    var steer=Body("Slerp",44).gameObject.AddComponent<ConfigurableJoint>();
    steer.rotationDriveMode=RotationDriveMode.Slerp;
    steer.slerpDrive=new JointDrive{positionSpring=2,positionDamper=.3f,maximumForce=.5f};
    steer.targetRotation=Quaternion.Euler(0,23,0);
    var motor=Body("Twist drive",48).gameObject.AddComponent<ConfigurableJoint>();
    motor.angularYMotion=motor.angularZMotion=ConfigurableJointMotion.Locked;
    motor.angularXDrive=new JointDrive{positionDamper=.05f,maximumForce=.35f};
    motor.targetAngularVelocity=Vector3.right*1.6f;
    var dynamicLink=Body("Runtime joint",52,true);
    var fuse=Body("Fuse",56).gameObject.AddComponent<FixedJoint>();fuse.breakForce=5;
    var tilted=Rail("Tilted axis",60);tilted.transform.rotation=Quaternion.Euler(0,30,18);
    tilted.axis=new Vector3(.8f,0,.6f);
    var worldSpace=Rail("World drive",64);worldSpace.transform.rotation=Quaternion.Euler(0,30,18);
    worldSpace.configuredInWorldSpace=true;
    var dial=Body("Limited angular drive",68).gameObject.AddComponent<ConfigurableJoint>();
    dial.angularYMotion=dial.angularZMotion=ConfigurableJointMotion.Locked;
    dial.angularXMotion=ConfigurableJointMotion.Limited;
    dial.lowAngularXLimit=new SoftJointLimit{limit=-35};dial.highAngularXLimit=new SoftJointLimit{limit=15};
    dial.angularXDrive=new JointDrive{positionDamper=.1f,maximumForce=.15f};
    dial.targetAngularVelocity=Vector3.right*1.6f;
    var accelerated=Body("Acceleration drive",72).gameObject.AddComponent<HingeJoint>();
    accelerated.useAcceleration=true;
    accelerated.useSpring=true;
    accelerated.spring=new JointSpring{spring=18,damper=4,targetPosition=55};
    accelerated.limits=new JointLimits{min=-20,max=40,contactDistance=2};
    accelerated.useLimits=true;
    var carrier=Body("Carrier",76);carrier.isKinematic=true;
    var carried=Body("Pivot",76.45f,true);
    carried.transform.rotation=Quaternion.Euler(10,0,18);
    var pivot=carried.gameObject.AddComponent<HingeJoint>();
    pivot.axis=Vector3.forward;pivot.anchor=Vector3.left*.45f;pivot.connectedBody=carrier;
    var probe=fuse.gameObject.AddComponent<HingeProbe>();
    probe.trace=true;probe.rotor=rotor;probe.stop=stop;probe.servo=servo;probe.fixedLink=weld;probe.ball=ball;
    probe.pendulum=pendulum;probe.tether=tether;probe.rail=rail;probe.steer=steer;probe.dynamicLink=dynamicLink;probe.fuse=fuse;
    Physics.SyncTransforms();
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene();
    if(!scene.IsValid()||scene==Physics.defaultPhysicsScene)throw new Exception("Expected an isolated physics scene");
    // Instantiate a fresh set in the destination scene, just as in a Lens
    // launch. Moving live constraints between scenes changes their sleep timing.
    var actual=(GameObject)UnityEngine.Object.Instantiate(root,preview);
    Physics.SyncTransforms();
    bodies=actual.GetComponentsInChildren<Rigidbody>().ToList();
    probe=actual.GetComponentInChildren<HingeProbe>();rotor=probe.rotor;rail=probe.rail;
    pin=probe.pendulum.GetComponent<HingeJoint>();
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
        rows.Add(new{step=i+1,poses=bodies.Select(State).ToArray(),rotor.angle,rotor.velocity,
            forces=new[]{pin.currentForce.y,probe.dynamicJoint.currentForce.y,rail.currentForce.y,rotor.currentTorque.y}});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,dt,names,probe.checks,rows}));
    File.WriteAllText("Builds/latest-hinges.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
