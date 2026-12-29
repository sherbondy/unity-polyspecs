using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEditor.Animations;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Wicket/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Wicket project required.");
var lastPath=last.path;
const string source="Assets/WicketClient.unity";
const string client="Wicket";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
var folder="Wicket"+Guid.NewGuid().ToString("N");
bool created=false;
bool saved=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<WicketTrial>();
    if(!AssetDatabase.CreateFolder("Assets",folder).Any())throw new InvalidOperationException("Temporary asset folder");
    created=true;
    var rig=new GameObject("Gate");
    var child=new GameObject("Bar");
    child.transform.SetParent(rig.transform,false);
    game.bar=child.AddComponent<BoxCollider>();
    game.ball=child.AddComponent<SphereCollider>();
    game.eye=rig.AddComponent<CircleCollider2D>();
    game.arch=rig.AddComponent<CapsuleCollider2D>();
    game.arch.offset=new Vector2(.125f,-.0625f);
    game.photo=rig.AddComponent<SpriteRenderer>();
    var tiles=new Texture2D(32,8,TextureFormat.RGBA32,false);
    var colors=new[]{Color.white,Color.red,Color.blue,Color.green};
    for(int y=0;y<8;y++)for(int x=0;x<32;x++)tiles.SetPixel(x,y,colors[x/8]);
    tiles.Apply();
    var art="Assets/"+folder+"/Tiles.asset";
    AssetDatabase.CreateAsset(tiles,art);
    var sprites=new Sprite[4];
    for(int i=0;i<4;i++){
        var entry=Sprite.Create(tiles,new Rect(i*8,0,8,8),new Vector2(.5f,.5f),8,0,SpriteMeshType.FullRect);
        entry.name="Frame"+i;
        AssetDatabase.AddObjectToAsset(entry,tiles);
        sprites[i]=entry;
    }
    game.photo.sprite=sprites[0];
    game.source=new AnimationClip{name="Opening",frameRate=12};
    AssetDatabase.CreateAsset(game.source,"Assets/"+folder+"/Opening.anim");
    var keys=Enumerable.Range(0,16).Select(i=>new ObjectReferenceKeyframe{time=i/12f,value=sprites[i%4]}).ToArray();
    AnimationUtility.SetObjectReferenceCurve(game.source,EditorCurveBinding.PPtrCurve("",typeof(SpriteRenderer),"m_Sprite"),keys);
    float length=16f/12;
    void Curve(string path,Type type,string property,AnimationCurve curve){
        AnimationUtility.SetEditorCurve(game.source,EditorCurveBinding.FloatCurve(path,type,property),curve);
    }
    Curve("",typeof(CapsuleCollider2D),"m_Offset.y",AnimationCurve.EaseInOut(0,-.25f,length,.25f));
    Curve("",typeof(CapsuleCollider2D),"m_Size.y",AnimationCurve.Linear(0,1.25f,length,2.25f));
    Curve("",typeof(CircleCollider2D),"m_Radius",AnimationCurve.Linear(0,.24f,length,.43f));
    Curve("Bar",typeof(BoxCollider),"m_Center.x",AnimationCurve.Linear(0,-1,length,1));
    Curve("Bar",typeof(BoxCollider),"m_Size.y",AnimationCurve.Linear(0,.25f,length,.8f));
    Curve("Bar",typeof(SphereCollider),"m_Radius",AnimationCurve.Linear(0,.8f,length,.4f));
    var closed=new AnimationClip{name="Closing",frameRate=12};
    AssetDatabase.CreateAsset(closed,"Assets/"+folder+"/Closing.anim");
    AnimationUtility.SetEditorCurve(closed,EditorCurveBinding.FloatCurve("",typeof(CapsuleCollider2D),"m_Size.y"),
        AnimationCurve.Linear(0,2.25f,.75f,1.25f));
    var controller=AnimatorController.CreateAnimatorControllerAtPath("Assets/"+folder+"/Gate.controller");
    var machine=controller.layers[0].stateMachine;
    var opening=machine.AddState("Opening");
    var closing=machine.AddState("Closing");
    opening.motion=game.source;
    closing.motion=closed;
    void ExtraClock(int frames,int fps){
        var id=$"Clock{frames}_{fps}";
        var clip=new AnimationClip{name=id,frameRate=fps};
        AssetDatabase.CreateAsset(clip,"Assets/"+folder+"/"+id+".anim");
        var sequence=Enumerable.Range(0,frames).Select(i=>new ObjectReferenceKeyframe{time=(float)i/fps,value=sprites[i%4]}).ToArray();
        AnimationUtility.SetObjectReferenceCurve(clip,EditorCurveBinding.PPtrCurve("",typeof(SpriteRenderer),"m_Sprite"),sequence);
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(CapsuleCollider2D),"m_Size.y"),
            AnimationCurve.Linear(0,1.25f,(float)frames/fps,2.25f));
        float seconds=(float)frames/fps;
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Bar",typeof(BoxCollider),"m_Center.y"),
            AnimationCurve.Linear(0,0,seconds,seconds));
        machine.AddState(id).motion=clip;
    }
    ExtraClock(16,24);
    ExtraClock(16,8);
    ExtraClock(32,24);
    ExtraClock(12,24);
    ExtraClock(15,15);
    ExtraClock(24,30);
    ExtraClock(20,12);
    ExtraClock(23,29);
    machine.defaultState=opening;
    var finish=opening.AddTransition(closing);
    finish.hasExitTime=true;
    finish.exitTime=0;
    finish.duration=0;
    finish.hasFixedDuration=true;
    var reset=closing.AddTransition(opening);
    reset.hasExitTime=true;
    reset.exitTime=1;
    reset.duration=0;
    reset.hasFixedDuration=true;
    game.clock=rig.AddComponent<Animator>();
    game.clock.runtimeAnimatorController=controller;
    game.clock.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    AssetDatabase.SaveAssets();
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.wicket",extension=Path.GetFullPath("Inputs/WicketTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_WICKET_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-wicket.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
    if(created&&!AssetDatabase.DeleteAsset("Assets/"+folder))throw new InvalidOperationException("Remove animation fixtures");
}
