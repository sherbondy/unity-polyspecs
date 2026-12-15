using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using Newtonsoft.Json;
using Object=UnityEngine.Object;

var scene=EditorSceneManager.NewPreviewScene();
var trash=new List<Object>();
var rows=new List<object>();
try{
    var root=EditorUtility.CreateGameObjectWithHideFlags("Player",HideFlags.HideAndDontSave,typeof(Animator));
    UnityEngine.SceneManagement.SceneManager.MoveGameObjectToScene(root,scene);
    var player=root.GetComponent<Animator>();
    player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    var clip=new AnimationClip{name="Loop",hideFlags=HideFlags.HideAndDontSave};
    trash.Add(clip);
    var binding=EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x");
    AnimationUtility.SetEditorCurve(clip,binding,AnimationCurve.Linear(0,0,2,3));
    foreach(var mode in new[]{"authored","any","fade","fixed"}){
        var controller=new AnimatorController{name="Preview",hideFlags=HideFlags.HideAndDontSave};
        var start=new AnimatorState{name="Rest",motion=clip,hideFlags=HideFlags.HideAndDontSave};
        var next=new AnimatorState{name="Run",motion=clip,hideFlags=HideFlags.HideAndDontSave};
        var machine=new AnimatorStateMachine{name="Surface",hideFlags=HideFlags.HideAndDontSave};
        var tr=new AnimatorStateTransition{destinationState=next,name="Launch",duration=.25f,hasFixedDuration=mode=="any",
            hasExitTime=false,hideFlags=HideFlags.HideAndDontSave};
        trash.AddRange(new Object[]{controller,machine,start,next,tr});
        machine.states=new[]{new ChildAnimatorState{state=start},new ChildAnimatorState{state=next}};
        machine.defaultState=start;
        controller.layers=new[]{new AnimatorControllerLayer{name="Surface",stateMachine=machine,defaultWeight=1}};
        controller.parameters=new[]{new AnimatorControllerParameter{name="Go",type=AnimatorControllerParameterType.Bool}};
        tr.conditions=new[]{new AnimatorCondition{parameter="Go",mode=AnimatorConditionMode.If}};
        if(mode=="authored")start.transitions=new[]{tr};
        if(mode=="any")machine.anyStateTransitions=new[]{tr};
        player.runtimeAnimatorController=controller;
        player.Rebind();
        player.Update(0);
        foreach(var moment in new[]{"initial","start","middle","end","after"}){
            switch(moment){
                case "start":
                    if(mode=="fade")player.CrossFade("Surface.Run",.25f);
                    else if(mode=="fixed")player.CrossFadeInFixedTime("Surface.Run",.25f);
                    else player.SetBool("Go",true);
                    player.Update(.05f);
                    player.SetBool("Go",false);
                    break;
                case "middle":player.Update(.1f);break;
                case "end":player.Update(.5f);break;
                case "after":player.Update(.01f);break;
            }
            var t=player.GetAnimatorTransitionInfo(0);
            var info=player.GetCurrentAnimatorStateInfo(0);
            var names=new[]{"Surface.Rest -> Surface.Run","Rest -> Run","Surface.Rest -> Run","AnyState -> Run","AnyState -> Surface.Run","Surface.AnyState -> Surface.Run","Surface.Run","Run","","Launch"};
            rows.Add(new{mode,moment,t.anyState,t.duration,t.fullPathHash,t.nameHash,t.userNameHash,durationUnit=t.durationUnit.ToString(),t.normalizedTime,
                inTransition=player.IsInTransition(0),current=info.shortNameHash,
                user=t.IsUserName("Launch"),blank=t.IsUserName(""),matches=names.Where(x=>t.IsName(x)).ToArray()});
        }
        player.runtimeAnimatorController=null;
    }
    Directory.CreateDirectory("Builds");
    File.WriteAllText("Builds/transitions.json",JsonConvert.SerializeObject(rows));
    return rows.Count;
}finally{
    foreach(var asset in trash)if(asset)Object.DestroyImmediate(asset);
    EditorSceneManager.ClosePreviewScene(scene);
}
