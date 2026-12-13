// Bake the folded mesh in a separate measurement object, then export the
// original system with no live particle state. No installed game assets.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Newtonsoft.Json;
using PS=UnityEngine.ParticleSystem;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/confetti-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=Color.white};
var mesh=ConfettiSetup.Fold();
var baked=new Mesh();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;cam.fieldOfView=40;cam.aspect=1.5f;
    ConfettiProbe Prepare(string name){
        var source=ConfettiSetup.Emitter(name,mesh,mat);
        var script=source.gameObject.AddComponent<ConfettiProbe>();
        script.source=source;
        return script;
    }
    var reference=Prepare("Reference");reference.Prepare();
    var renderer=reference.GetComponent<ParticleSystemRenderer>();
    var samples=new List<object>();
    var buffer=new PS.Particle[16];
    for(int j=0;j<24;j++){
        if(j!=0)reference.source.Simulate(.04f,false,false,false);
        renderer.BakeMesh(baked,cam,ParticleSystemBakeMeshOptions.Default);
        if(baked.vertexCount!=10)throw new InvalidDataException("Expected two folded meshes, got "+baked.vertexCount);
        samples.Add(new{vertices=baked.vertices.SelectMany(p=>new[]{p.x,p.y,p.z}).ToArray(),indices=baked.triangles});
    }
    int checks=reference.checks;
    UnityEngine.Object.DestroyImmediate(reference.gameObject);
    var probe=Prepare("Folded paper");probe.trace=true;
    var floor=new GameObject("Floor");floor.layer=27;
    var collider=floor.AddComponent<BoxCollider>();collider.center=Vector3.down*.1f;collider.size=new Vector3(5,.2f,5);
    Physics.SyncTransforms();
    var contact=new List<object>();
    foreach(bool plane in new[]{true,false}){
        foreach(float bounce in new[]{0,.4f,1}){
            var rain=ConfettiSetup.Emitter((plane?"Plane ":"World ")+contact.Count,mesh,mat);
            var main=rain.main;main.simulationSpace=plane?ParticleSystemSimulationSpace.Local:ParticleSystemSimulationSpace.World;
            main.startSize3D=false;main.startSize=.04f;
            var hit=rain.collision;hit.type=plane?ParticleSystemCollisionType.Planes:ParticleSystemCollisionType.World;
            hit.bounce=bounce;hit.sendCollisionMessages=true;
            if(plane)hit.SetPlane(0,floor.transform);
            var frames=new List<float[]>();
            rain.Simulate(0,false,true,false);
            rain.Emit(new PS.EmitParams{position=Vector3.up*.118f,velocity=new Vector3(1,-1,0),applyShapeToPosition=false},1);
            for(int i=0;i<12;i++){
                rain.Simulate(.04f,false,false,false);
                int count=rain.GetParticles(buffer);
                var p=buffer[0];
                frames.Add(new[]{count,p.position.x,p.position.y,p.velocity.x,p.velocity.y,p.remainingLifetime});
            }
            rain.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
            if(rain.name=="World 4"){
                var record=rain.gameObject.AddComponent<ParticleHitProbe>();
                record.source=rain;
            }
            contact.Add(new{name=rain.name,frames});
        }
    }
    var modes=new List<object>();
    foreach(var mode in new[]{ParticleSystemRingBufferMode.PauseUntilReplaced,ParticleSystemRingBufferMode.LoopUntilReplaced}){
        var cycle=ConfettiSetup.Emitter(mode.ToString(),mesh,mat);
        var m=cycle.main;m.maxParticles=3;m.startLifetime=.4f;m.ringBufferMode=mode;m.ringBufferLoopRange=new Vector2(.25f,.75f);
        var c=cycle.collision;c.enabled=false;
        cycle.Simulate(0,false,true,false);
        var frames=new List<object>();
        for(int i=0;i<18;i++){
            bool emit=i==0||i==2||i==3||i==4||i==11||i==12;
            if(emit)cycle.Emit(new PS.EmitParams{position=new Vector3(i,0,0),velocity=Vector3.forward,applyShapeToPosition=false},1);
            cycle.Simulate(.1f,false,false,false);
            int count=cycle.GetParticles(buffer);
            frames.Add(new{emit,points=buffer.Take(count).Select(p=>new[]{p.position.x,p.position.z,p.remainingLifetime}).ToArray()});
        }
        modes.Add(new{name=cycle.name,frames});
        cycle.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    }
    var json=JsonConvert.SerializeObject(new{checks,samples,contact,modes});
    var input=Path.GetFullPath("Builds/confetti-proof.js");
    File.WriteAllText(input,"const paperReference="+json+";\n"+File.ReadAllText("../Validation/Interop/ConfettiTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.confetti",includeAudio=false,extension=input};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-confetti.txt",dir);
    return new{dir,checks,result.Failed,result.packageBytes,result.methods,result.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mesh);UnityEngine.Object.DestroyImmediate(baked);UnityEngine.Object.DestroyImmediate(mat);
}
