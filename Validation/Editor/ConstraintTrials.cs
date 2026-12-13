// Run in an idle Playground. An isolated scene samples native Unity constraints
// after the player loop, exports the same hierarchy and closes itself.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;
if(Application.isPlaying||EditorApplication.isCompiling)throw new InvalidOperationException("Use a clean Edit Mode session.");
var previous=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Tests/constraints-"+Guid.NewGuid().ToString("N"));
var sourceA=new GameObject("Lead").transform;
var sourceB=new GameObject("Follow").transform;
var stage=new GameObject("Root").transform;
var nodes=new List<Transform>();
var sampler=new List<object>();
void Apply(int i)
{
    float k=i*.125f;
    sourceA.position=new Vector3(4-k,.5f+k,3+k*.2f);
    sourceB.position=new Vector3(-2+k*.7f,3,6-k);
    sourceA.eulerAngles=new Vector3(k*7,32,38-k*6);
    sourceB.eulerAngles=new Vector3(13,-35+k*7,45);
    sourceA.localScale=new Vector3(1+k*.1f,2,.5f);
    sourceB.localScale=new Vector3(1,1,3);
}
float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
float[] Q(Quaternion q)=>new[]{q.x,q.y,q.z,q.w};
object Frame(Transform t)=>new{name=t.name,p=V(t.localPosition),q=Q(t.localRotation),s=V(t.localScale)};
int frame=-2;
void Record()
{
    if(!scene.isLoaded){EditorApplication.update-=Record;return;}
    try{
        if(frame>=0)sampler.Add(new{i=frame,sources=new[]{Frame(sourceA),Frame(sourceB)},targets=nodes.Select(t=>Frame(t)).ToArray()});
        if(++frame>=32){
            EditorApplication.update-=Record;
            File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(sampler));
            File.WriteAllText("Builds/latest-constraints.txt",dir);
            EditorSceneManager.CloseScene(scene,true);return;
        }
        Apply(Math.Max(0,frame));EditorApplication.QueuePlayerLoopUpdate();
    }catch{
        EditorApplication.update-=Record;
        EditorSceneManager.CloseScene(scene,true);throw;
    }
}
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();cam.tag="MainCamera";cam.transform.position=Vector3.back*5;
    stage.localPosition=new Vector3(-2,1,2);stage.localScale=Vector3.one*2;stage.eulerAngles=new Vector3(0,0,25);
    Apply(0);
    foreach(string scenario in new[]{"Full","Partial","Mix","Remainder","Masked","Root","ForwardX","UpObject","UpRotation","Vector","NoSource","Zero"})
    foreach(Type type in new[]{typeof(PositionConstraint),typeof(RotationConstraint),typeof(ScaleConstraint),typeof(ParentConstraint),typeof(AimConstraint),typeof(LookAtConstraint)}){
        var t=new GameObject(type.Name+" "+scenario).transform;
        if(scenario!="Root")t.SetParent(stage,false);
        nodes.Add(t);
        var restP=new Vector3(.25f,.55f,.1f);
        var restR=new Vector3(8,15,-6);
        var restS=new Vector3(.8f,.7f,.6f);
        t.localPosition=restP;t.localEulerAngles=restR;t.localScale=restS;
        var offsetP=new Vector3(.3f,-.15f,.05f);
        var offsetR=new Vector3(7,-8,5);
        var axes=scenario=="Masked"?Axis.X|Axis.Z:Axis.X|Axis.Y|Axis.Z;
        var c=(IConstraint)t.gameObject.AddComponent(type);
        if(scenario!="NoSource")c.AddSource(new ConstraintSource{sourceTransform=sourceA,weight=scenario=="Remainder"?.6f:scenario=="Zero"?0:1});
        if(scenario=="Mix")c.AddSource(new ConstraintSource{sourceTransform=sourceB,weight=.4f});
        c.weight=scenario=="Partial"||scenario=="Remainder"?.45f:1;
        if(c is PositionConstraint pos){
            pos.translationAtRest=restP;pos.translationOffset=offsetP;pos.translationAxis=axes;
        }else if(c is RotationConstraint rot){
            rot.rotationAtRest=restR;rot.rotationOffset=offsetR;rot.rotationAxis=axes;
        }else if(c is ScaleConstraint scale){
            scale.scaleAtRest=restS;scale.scaleOffset=scenario=="ForwardX"?Vector3.one:scenario=="UpObject"?new Vector3(2,.5f,1.5f):offsetP;scale.scalingAxis=axes;
        }else if(c is ParentConstraint par){
            par.translationAtRest=restP;par.rotationAtRest=restR;
            for(int j=0;j<c.sourceCount;j++){par.SetTranslationOffset(j,offsetP*(1+j));par.SetRotationOffset(j,offsetR*(1+j));}
            par.translationAxis=axes;par.rotationAxis=axes;
        }else if(c is AimConstraint aim){
            aim.rotationAtRest=restR;aim.rotationOffset=offsetR;aim.rotationAxis=axes;
            aim.aimVector=Vector3.forward;aim.upVector=Vector3.up;
            aim.worldUpType=AimConstraint.WorldUpType.SceneUp;
            if(scenario=="ForwardX")aim.aimVector=Vector3.right;
            if(scenario=="UpObject"){aim.worldUpObject=sourceB;aim.worldUpType=AimConstraint.WorldUpType.ObjectUp;}
            if(scenario=="UpRotation"){aim.worldUpObject=sourceB;aim.worldUpType=AimConstraint.WorldUpType.ObjectRotationUp;}
            if(scenario=="Vector"){aim.worldUpVector=new Vector3(1,1,0);aim.worldUpType=AimConstraint.WorldUpType.Vector;}
        }else if(c is LookAtConstraint look){
            look.rotationAtRest=restR;look.rotationOffset=offsetR;look.roll=18;
            if(scenario=="UpObject"){look.useUpObject=true;look.worldUpObject=sourceB;}
        }
        c.locked=true;c.constraintActive=true;
    }
    var extra=new GameObject("Scripted").AddComponent<PositionConstraint>();
    var probe=extra.gameObject.AddComponent<PolySpecs.Checks.ConstraintProbe>();
    probe.lead=sourceA;probe.follow=sourceB;
    probe.link=nodes[3].GetComponent<ParentConstraint>();
    var report=LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{includeAudio=false,packageId="dev.polyspecs.tests.constraints"});
    SceneManager.SetActiveScene(previous);
    if(report.Failed){EditorSceneManager.CloseScene(scene,true);return new{dir,report.issues};}
    EditorApplication.update+=Record;EditorApplication.QueuePlayerLoopUpdate();
    return new{dir,scheduled=nodes.Count,issues=report.issues.Take(4)};
}catch{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);throw;
}
