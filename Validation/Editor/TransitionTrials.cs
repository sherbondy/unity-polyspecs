using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
var selected=Selection.activeObject;
var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(test);
var token=Guid.NewGuid().ToString("N");
var dir=Path.GetFullPath("Builds/Tests/transitions-"+token);
var temp="Assets/TransitionTrial-"+token;
try{
    AssetDatabase.CreateFolder("Assets","TransitionTrial-"+token);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var rig=new GameObject("UI hands");
    var manager=rig.AddComponent<XRInteractionManager>();
    var hands=rig.AddComponent<PolyHands>();
    var hand=new GameObject("Left ray").AddComponent<SpecsInteractor>();
    hand.transform.SetParent(rig.transform,false);
    hand.source=SpatialSource.Left;hand.targeting=TargetMode.RayOnly;hand.interactionManager=manager;
    var poke=XrSetup.AddPoke(hands,SpatialSource.Right);
    poke.pokeDepth=.14f;poke.pokeHoverRadius=.105f;poke.clickUIOnDown=false;
    var canvas=new GameObject("Transitions",typeof(RectTransform),typeof(Canvas)).GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=cam;
    canvas.transform.localScale=Vector3.one*.004f;
    ((RectTransform)canvas.transform).sizeDelta=new Vector2(240,120);
    XrSetup.PrepareCanvas(canvas);

    var states=new[]{"Idle","Over","Contact","Blocked","Focus"};
    var palette=new[]{Color.white,Color.cyan,Color.green,Color.red,Color.yellow};
    var atlas=new Texture2D(80,16,TextureFormat.RGBA32,false){name="States",filterMode=FilterMode.Point};
    for(int y=0;y<16;y++)for(int x=0;x<80;x++)atlas.SetPixel(x,y,palette[x/16]);
    atlas.Apply();AssetDatabase.CreateAsset(atlas,temp+"/Palette.asset");
    var frames=new Sprite[states.Length];
    for(int i=0;i<frames.Length;i++){
        var frame=Sprite.Create(atlas,new Rect(i*16,0,16,16),Vector2.one*.5f,100,0,SpriteMeshType.FullRect);
        frame.name=states[i];frames[i]=frame;
        AssetDatabase.AddObjectToAsset(frame,atlas);
    }
    Button Target(string name,float x){
        var icon=new GameObject(name,typeof(RectTransform),typeof(Image)).GetComponent<Image>();
        icon.transform.SetParent(canvas.transform,false);
        icon.rectTransform.anchoredPosition=new Vector2(x,0);
        icon.rectTransform.sizeDelta=new Vector2(62,62);icon.sprite=frames[0];
        var b=icon.gameObject.AddComponent<Button>();b.targetGraphic=icon;return b;
    }
    var left=Target("Animator",-45);var right=Target("Swatches",45);
    right.transition=Selectable.Transition.SpriteSwap;
    right.spriteState=new SpriteState{highlightedSprite=frames[1],pressedSprite=frames[2],
        disabledSprite=frames[3],selectedSprite=frames[4]};
    left.transition=Selectable.Transition.Animation;
    left.animationTriggers=new AnimationTriggers{normalTrigger=states[0],highlightedTrigger=states[1],
        pressedTrigger=states[2],disabledTrigger=states[3],selectedTrigger=states[4]};
    left.image.type=Image.Type.Filled;
    left.image.fillMethod=Image.FillMethod.Radial360;

    var controller=AnimatorController.CreateAnimatorControllerAtPath(temp+"/Feedback.controller");
    var machine=controller.layers[0].stateMachine;
    for(int i=0;i<states.Length;i++){
        string key=states[i];
        controller.AddParameter(key,AnimatorControllerParameterType.Trigger);
        var clip=new AnimationClip{name=key,frameRate=60};
        AssetDatabase.CreateAsset(clip,temp+"/"+key+".anim");
        var curve=AnimationCurve.Constant(0,.25f,.2f*(i+1));
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Image),"m_FillAmount"),curve);
        AnimationUtility.SetObjectReferenceCurve(clip,EditorCurveBinding.PPtrCurve("",typeof(Image),"m_Sprite"),
            new[]{new ObjectReferenceKeyframe{time=0,value=frames[i]}});
        var state=machine.AddState(key);state.motion=clip;
        if(i==0)machine.defaultState=state;
        var edge=machine.AddAnyStateTransition(state);
        edge.duration=0;edge.hasExitTime=false;edge.canTransitionToSelf=false;
        edge.AddCondition(AnimatorConditionMode.If,0,key);
    }
    var animator=left.gameObject.AddComponent<Animator>();
    animator.applyRootMotion=false;animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    animator.runtimeAnimatorController=controller;
    Canvas.ForceUpdateCanvases();
    var options=new PolySpecs.Editor.BuildOptions{
        packageId="dev.polyspecs.tests.transitions",includeAudio=false,
        extension=Path.GetFullPath("../Validation/Interop/TransitionTrace.js")
    };
    var report=LensBuild.Build(dir,options);
    if(report.Failed)return new{dir,report.issues};
    var measured=new List<object>();
    animator.Rebind();
    foreach(var key in states){
        foreach(var other in states)animator.ResetTrigger(other);
        animator.SetTrigger(key);
        for(int k=0;k<6;k++)animator.Update(1f/60);
        var active=animator.GetCurrentAnimatorStateInfo(0);
        measured.Add(new{key,active.shortNameHash,fill=left.image.fillAmount,sprite=left.image.sprite.name});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(measured));
    File.WriteAllText("Builds/latest-transitions.txt",dir);
    return new{dir,report.Failed,report.issues,measured};
}finally{
    Selection.activeObject=selected;
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(test,true);
    if(AssetDatabase.IsValidFolder(temp))AssetDatabase.DeleteAsset(temp);
}
