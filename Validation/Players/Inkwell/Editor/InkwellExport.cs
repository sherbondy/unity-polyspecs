using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Inkwell/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Inkwell project required.");
var lastPath=last.path;
const string source="Assets/InkwellClient.unity";
const string client="Inkwell";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
bool saved=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<InkwellTrial>();
    cam.orthographic=false;
    cam.fieldOfView=60;
    cam.transform.SetPositionAndRotation(new Vector3(0,0,-2),Quaternion.identity);
    var events=new GameObject("Events").AddComponent<EventSystem>();
    var input=game.input=events.gameObject.AddComponent<XRUIInputModule>();
    input.enableXRInput=true;
    input.enableMouseInput=input.enableTouchInput=input.enableGamepadInput=input.enableJoystickInput=false;
    input.enableBuiltinActionsAsFallback=false;
    input.uiCamera=cam;
    var canvas=new GameObject("Board",typeof(RectTransform)).AddComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=cam;
    ((RectTransform)canvas.transform).sizeDelta=new Vector2(3,3);
    canvas.transform.position=Vector3.forward;
    var caster=canvas.gameObject.AddComponent<TrackedDeviceGraphicRaycaster>();
    caster.checkFor2DOcclusion=caster.checkFor3DOcclusion=false;
    T Control<T>(string name,float x,float y,float width) where T:Selectable
    {
        var image=new GameObject(name,typeof(RectTransform)).AddComponent<Image>();
        image.gameObject.layer=5;
        image.rectTransform.SetParent(canvas.transform,false);
        image.rectTransform.anchoredPosition=new Vector2(x,y);
        image.rectTransform.sizeDelta=new Vector2(width,.5f);
        var control=image.gameObject.AddComponent<T>();
        control.targetGraphic=image;
        control.transition=Selectable.Transition.None;
        return control;
    }
    game.button=Control<Button>("Button",-.6f,0,1);
    game.flag=Control<Toggle>("Flag",.6f,0,1);
    game.flag.isOn=false;
    var level=game.level=Control<Slider>("Level",0,-.75f,2);
    var knob=new GameObject("Thumb",typeof(RectTransform)).AddComponent<Image>();
    knob.rectTransform.SetParent(level.transform,false);
    knob.rectTransform.sizeDelta=new Vector2(.1f,0);
    knob.raycastTarget=false;
    level.handleRect=knob.rectTransform;
    level.value=.5f;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.inkwell",extension=Path.GetFullPath("Inputs/InkwellTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_INKWELL_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-inkwell.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
