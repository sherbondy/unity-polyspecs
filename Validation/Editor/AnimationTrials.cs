// Build a small real AnimatorController in a temporary asset directory. Record
// exact Unity state and transforms using manual Animator.Update at 60 Hz.
using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using PolySpecs.Checks;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Object=UnityEngine.Object;
var original=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
string suffix=Guid.NewGuid().ToString("N");
var folder=Path.GetFullPath("Builds/Tests/Animation-"+suffix);
var temp="Assets/AnimationTrial-"+suffix;
AssetDatabase.CreateFolder("Assets","AnimationTrial-"+suffix);
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=new Color(1,.65f,.26f)};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var root=new GameObject("Controller");
    var animator=root.AddComponent<Animator>();animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;animator.applyRootMotion=false;
    var marker=GameObject.CreatePrimitive(PrimitiveType.Cube);
    marker.name="Marker";marker.transform.SetParent(root.transform,false);
    marker.transform.localScale=new Vector3(.37f,.12f,.14f);
    marker.GetComponent<MeshRenderer>().sharedMaterial=mat;
    Object.DestroyImmediate(marker.GetComponent<Collider>());
    var controller=AnimatorController.CreateAnimatorControllerAtPath(temp+"/Graph.controller");
    var fsm=controller.layers[0].stateMachine;
    controller.AddParameter("Rising",AnimatorControllerParameterType.Bool);
    controller.AddParameter("Mix",AnimatorControllerParameterType.Float);
    controller.AddParameter("Dip",AnimatorControllerParameterType.Trigger);
    AnimationClip Curve(string name,float duration,float y,float amplitude,bool loop)
    {
        var clip=new AnimationClip{name=name,frameRate=60};
        AssetDatabase.CreateAsset(clip,temp+"/"+name+".anim");
        void Track(string property,float low,float high)
        {
            var curve=new AnimationCurve(new Keyframe(0,low),new Keyframe(duration*.5f,high),new Keyframe(duration,low));
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Marker",typeof(Transform),property),curve);
        }
        Track("m_LocalPosition.y",y,y+amplitude);
        Track("localEulerAnglesRaw.z",y*100,y*100+amplitude*180);
        var settings=AnimationUtility.GetAnimationClipSettings(clip);
        settings.loopTime=loop;settings.stopTime=duration;
        AnimationUtility.SetAnimationClipSettings(clip,settings);
        return clip;
    }
    var idle=fsm.AddState("Idle");idle.motion=Curve("Rest",1,-.05f,.05f,true);
    var rise=fsm.AddState("Float");rise.tag="Rising";
    var tree=new BlendTree{name="Height",blendParameter="Mix",blendType=BlendTreeType.Simple1D,useAutomaticThresholds=false};
    AssetDatabase.AddObjectToAsset(tree,controller);
    var low=Curve("Lift",1,.16f,.10f,true);var high=Curve("Climb",1,.25f,.23f,true);
    foreach(var clip in new[]{low,high})
        AnimationUtility.SetAnimationEvents(clip,new[]{new AnimationEvent{time=.25f,functionName="Pulse",intParameter=3}});
    tree.AddChild(low,0f);tree.AddChild(high,1f);rise.motion=tree;
    var dive=fsm.AddState("Dive");dive.motion=Curve("Dip",.8f,.05f,-.25f,false);
    AnimatorStateTransition Transition(AnimatorState from,AnimatorState to,float span,string condition)
    {
        var t=from.AddTransition(to);t.hasFixedDuration=true;t.duration=span;t.offset=0;
        t.hasExitTime=condition==null;t.exitTime=.74f;
        if(condition!=null)t.AddCondition(AnimatorConditionMode.If,0,condition);
        return t;
    }
    Transition(idle,rise,.20f,"Rising");Transition(rise,dive,.10f,"Dip");Transition(dive,idle,.15f,null);
    fsm.defaultState=idle;
    EditorUtility.SetDirty(controller);AssetDatabase.SaveAssets();
    animator.runtimeAnimatorController=controller;
    var driver=root.AddComponent<AnimationProbe>();
    driver.animator=animator;driver.indicator=marker.transform;
    var report=LensBuild.Build(folder,new BuildOptions{packageId="dev.polyspecs.tests.animator",extension="../Validation/Interop/AnimationTrace.js"});
    File.WriteAllText("Builds/latest-animation.txt",folder);
    if(report.accepted)
    {
        animator.Rebind();animator.Update(0);
        var frames=new JArray();
        for(int i=0;i<200;i++){
            driver.Apply(i);
            animator.Update(1f/60);
            var current=animator.GetCurrentAnimatorStateInfo(0);
            var next=animator.GetNextAnimatorStateInfo(0);
            var q=marker.transform.localRotation;
            frames.Add(new JObject{{"i",i},{"state",current.shortNameHash},{"next",next.shortNameHash},
                {"blending",animator.IsInTransition(0)},{"t",current.normalizedTime},{"n",next.normalizedTime},
                {"y",marker.transform.localPosition.y},{"q",new JArray(q.x,q.y,q.z,q.w)}});
        }
        File.WriteAllText(folder+"/unity.json",frames.ToString(Formatting.None));
    }
    return new{folder,report.accepted,report.issues,report.methods,report.packageBytes};
}finally{
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(scene,true);Object.DestroyImmediate(mat);
    if(AssetDatabase.IsValidFolder(temp))AssetDatabase.DeleteAsset(temp);
}
