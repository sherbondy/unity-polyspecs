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
using UnityEditor.Animations;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/loop-"+Guid.NewGuid().ToString("N"));
var suffix=Guid.NewGuid().ToString("N");
var temp="Assets/LoopTrial-"+suffix;
AssetDatabase.CreateFolder("Assets","LoopTrial-"+suffix);
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{
        packageId="dev.polyspecs.tests.loop",includeAudio=false,
        extension=Path.GetFullPath("../Validation/Interop/LoopTrace.js")
    };
    var key=EditorCurveBinding.FloatCurve("Marker",typeof(Transform),"m_LocalPosition.x");
    AnimationClip CreateSwing(string name,float duration,bool loop)
    {
        var clip=new AnimationClip{name=name,frameRate=60};
        AssetDatabase.CreateAsset(clip,temp+"/"+name+".anim");
        AnimationUtility.SetEditorCurve(clip,key,AnimationCurve.Linear(0,0,duration,.2f));
        var settings=AnimationUtility.GetAnimationClipSettings(clip);
        settings.loopTime=loop;settings.stopTime=duration;
        AnimationUtility.SetAnimationClipSettings(clip,settings);
        AnimationUtility.SetAnimationEvents(clip,new[]{
            new AnimationEvent{functionName="BeginAction",time=0},
            new AnimationEvent{functionName="FinishAction",time=duration}
        });
        return clip;
    }
    var shortSwing=CreateSwing("Swing",20f/60f,true);
    var loopSwing=CreateSwing("Repeat",40f/60f,true);
    var onceSwing=CreateSwing("Once",40f/60f,false);
    var idle=new AnimationClip{name="Idle",frameRate=60};
    AssetDatabase.CreateAsset(idle,temp+"/Idle.anim");
    AnimationUtility.SetEditorCurve(idle,key,AnimationCurve.Linear(0,0,1,0));
    var trials=new List<LoopProbe>();
    foreach(var (clip,limit) in new[]{(shortSwing,1f),(shortSwing,2f),(shortSwing,-1f),(loopSwing,1f),(onceSwing,1f),(onceSwing,.25f)}){
        var actor=new GameObject("Actor "+trials.Count);
        var label=new GameObject("Marker");
        label.transform.SetParent(actor.transform,false);
        var animator=actor.AddComponent<Animator>();animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
        var probe=actor.AddComponent<LoopProbe>();trials.Add(probe);
        var controller=AnimatorController.CreateAnimatorControllerAtPath(temp+"/Loop"+trials.Count+".controller");
        var fsm=controller.layers[0].stateMachine;
        var swing=fsm.AddState("Swing");swing.motion=clip;fsm.defaultState=swing;
        var over=fsm.AddState("Idle");over.motion=idle;
        if(limit>=0){
            var exit=swing.AddTransition(over);exit.hasExitTime=true;
            exit.exitTime=limit;exit.hasFixedDuration=true;exit.duration=0;
        }
        animator.runtimeAnimatorController=controller;
    }
    AssetDatabase.SaveAssets();
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.Failed,report.issues};
    var results=new List<object>();
    foreach(float dt in new[]{1f/60,.05f,.08f,1f/6,1f/3}){
        foreach(var probe in trials){
            var animator=probe.GetComponent<Animator>();animator.Rebind();
            probe.begins=probe.ends=0;probe.busy=false;
            int count=Mathf.CeilToInt(.82f/dt);
            for(int i=0;i<count;i++){
                animator.Update(dt);
                var active=animator.GetCurrentAnimatorStateInfo(0);
                results.Add(new{dt,i,actor=probe.name,probe.begins,probe.ends,probe.busy,idle=active.IsName("Idle")});
            }
        }
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(results));
    File.WriteAllText("Builds/latest-loop.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    AssetDatabase.DeleteAsset(temp);
}
