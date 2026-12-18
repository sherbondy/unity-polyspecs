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
var dir=Path.GetFullPath("Builds/Tests/effectors-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.effectors",includeAudio=false};
    var root=new GameObject("Fixtures");
    var bodies=new List<Rigidbody2D>();
    var velocities=new Dictionary<Rigidbody2D,(Vector2 v,float angular)>();
    GameObject Node(string name,float x,float y,float z=0){
        var go=new GameObject(name);
        go.transform.SetParent(root.transform);
        go.transform.SetPositionAndRotation(new Vector3(x,y,0),Quaternion.Euler(0,0,z));
        return go;
    }
    T Field<T>(float x,float y=0,float angle=0,bool solid=false) where T:Effector2D{
        var go=Node(typeof(T).Name,x,y,angle);
        var shape=go.AddComponent<BoxCollider2D>();
        shape.size=solid?new Vector2(9,.3f):new Vector2(8,7);
        shape.isTrigger=!solid;
        var field=go.AddComponent<T>();shape.usedByEffector=true;
        return field;
    }
    Rigidbody2D Body(string name,float x,float y,float gravity=0,float angle=0,bool circle=false){
        var go=Node(name,x,y,angle);
        var body=go.AddComponent<Rigidbody2D>();
        if(circle)go.AddComponent<CircleCollider2D>().radius=.25f;
        else go.AddComponent<BoxCollider2D>().size=new Vector2(.55f,.5f);
        body.gravityScale=gravity;body.angularDamping=0;
        bodies.Add(body);return body;
    }
    void Velocity(Rigidbody2D b,float x,float y,float a=0){
        b.linearVelocity=new Vector2(x,y);b.angularVelocity=a;
        velocities[b]=(b.linearVelocity,a);
    }
    var probe=Node("Probe",0,0).AddComponent<EffectorProbe>();
    probe.wind=Field<AreaEffector2D>(0,0,15);
    probe.wind.forceAngle=25;probe.wind.linearDamping=.8f;probe.wind.angularDamping=1.3f;
    probe.carrier=Body("Wind",0,0);probe.carrier.mass=1.25f;Velocity(probe.carrier,0,0,47);
    probe.pull=Field<PointEffector2D>(12);
    probe.attracted=Body("Pull",14,.5f);
    var linear=Field<PointEffector2D>(24);
    linear.forceMode=EffectorForceMode2D.InverseLinear;linear.forceMagnitude=4;linear.distanceScale=1.4f;
    Body("Push",23,.5f);
    var ignored=Field<AreaEffector2D>(36);
    ignored.colliderMask=0;Body("Excluded",36,0);
    probe.fluid=Field<BuoyancyEffector2D>(48);
    probe.fluid.density=5;probe.fluid.flowMagnitude=1;probe.fluid.linearDamping=1;probe.fluid.angularDamping=.25f;
    probe.floatBox=Body("Float",45,-1,1);probe.floatBox.mass=.8f;Velocity(probe.floatBox,.5f,0,20);
    probe.dryBox=Body("Dry",47,2,1);
    Body("Partly submerged",49,.16f,1,25);
    var round=Body("Bob",51,-.03f,1,0,true);round.mass=.4f;
    probe.belt=Field<SurfaceEffector2D>(60,0,0,true);
    probe.belt.forceScale=.15f;probe.belt.useFriction=false;probe.belt.useBounce=false;
    probe.parcel=Body("Parcel",60,.4f,1);
    probe.bridge=Field<PlatformEffector2D>(72,0,0,true);
    probe.bridge.useOneWay=true;probe.bridge.useOneWayGrouping=true;
    probe.jumper=Body("Jumper",70,-1,1);Velocity(probe.jumper,0,7);
    probe.falling=Body("Falling",74,.8f,1);
    var carousel=Field<SurfaceEffector2D>(84,0,0,true);
    carousel.useContactForce=true;carousel.useFriction=false;
    Body("Conveyor wheel",84,.4f,1,0,true);
    var torque=Field<AreaEffector2D>(96);
    torque.forceTarget=EffectorSelection2D.Collider;torque.forceAngle=80;torque.forceMagnitude=3;
    var torqueBody=Body("Offset",96,0);
    torqueBody.GetComponent<BoxCollider2D>().offset=Vector2.right*.15f;torqueBody.centerOfMass=Vector2.zero;
    var tide=Field<BuoyancyEffector2D>(108,-1);
    tide.density=3;tide.flowMagnitude=4;tide.flowAngle=-15;tide.surfaceLevel=.1f;
    Body("Stream",108,-2,0);
    probe.trace=true;Physics2D.SyncTransforms();
    opts.extension=Path.GetFullPath("../Validation/Interop/EffectorTrace.js");
    if(File.Exists("AgentScripts/EffectorTrace.js"))opts.extension=Path.GetFullPath("AgentScripts/EffectorTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    // Export the same unstepped scene with the native solver. Keep the
    // reference outside the Lens so that comparison uses independent data.
    var accelerated=Path.Combine(dir,"Accelerated");
    opts.physics2D=PhysicsBackend2D.Accelerated;
    opts.packageId="dev.polyspecs.tests.effectorsteps";
    opts.native=true;
    opts.extension=Path.Combine(Path.GetDirectoryName(opts.extension),"EffectorSteps.js");
    var second=LensBuild.Build(accelerated,opts);
    if(!second.accepted||!second.signatureVerified||!second.nativePlanar)
        throw new InvalidDataException(second.ToJson());
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required");
    SceneManager.MoveGameObjectToScene(root,preview);
    foreach(var p in velocities){p.Key.linearVelocity=p.Value.v;p.Key.angularVelocity=p.Value.angular;}
    probe.trace=false;
    Physics2D.SyncTransforms();
    float[] State(Rigidbody2D b)=>new[]{b.position.x,b.position.y,b.rotation,b.linearVelocity.x,b.linearVelocity.y,b.angularVelocity,b.totalForce.x,b.totalForce.y,b.totalTorque};
    var rows=new List<object>();
    for(int i=0;i<60;i++){
        probe.Drive();
        if(!scene.Simulate(.02f))throw new Exception("No physics step");
        rows.Add(new{step=i+1,poses=bodies.Select(State).ToArray()});
    }
    var names=bodies.Select(b=>b.name).ToArray();
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,names,probe.checks,rows}));
    File.WriteAllText("Builds/latest-effectors.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,accelerated,second.packageBytes,second.sha256};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
