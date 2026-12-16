using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using PolySpecs.Checks;
using PolySpecs.Editor;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using UnityEngine.XR.Interaction.Toolkit;

// Playground reads the repository. Standalone consumer labs stage the
// two observers inside the project along with their other test inputs.
var traces=Directory.Exists("../Validation/Interop")?"../Validation/Interop":"Inputs";
var previous=SceneManager.GetActiveScene();
var selected=Selection.activeObject;
var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(test);
var dir=Path.GetFullPath("Builds/Tests/choices-"+Guid.NewGuid().ToString("N"));
var ink=Sprite.Create(Texture2D.whiteTexture,new Rect(0,0,2,2),Vector2.one*.5f);
var observer=Path.GetTempFileName();
try{
    File.WriteAllText(observer,File.ReadAllText(Path.Combine(traces,"ManagedEntries.js"))+"\n"+
        File.ReadAllText(Path.Combine(traces,"ChoiceTrace.js")));
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var rig=new GameObject("UI hands");
    var manager=rig.AddComponent<XRInteractionManager>();
    var hands=rig.AddComponent<PolyHands>();
    var hand=new GameObject("Ray").AddComponent<SpecsInteractor>();
    hand.transform.SetParent(rig.transform,false);
    hand.source=PolySpecs.SpatialSource.Left;hand.targeting=TargetMode.RayOnly;hand.interactionManager=manager;
    var poke=XrSetup.AddPoke(hands,PolySpecs.SpatialSource.Right);
    poke.pokeDepth=.14f;poke.pokeHoverRadius=.105f;poke.clickUIOnDown=false;
    var canvas=new GameObject("Lists",typeof(RectTransform),typeof(Canvas)).GetComponent<Canvas>();
    canvas.worldCamera=cam;
    ink.name="Entry icon";
    var probe=ChoiceSetup.Make(canvas,ink);
    XrSetup.PrepareCanvas(canvas);
    probe.trace=true;
    var options=new PolySpecs.Editor.BuildOptions{
        apiUsageFrame=245,packageId="dev.polyspecs.tests.choices",includeAudio=false,
        extension=observer
    };
    var report=LensBuild.Build(dir,options);
    if(!report.Failed)File.WriteAllText("Builds/latest-choices.txt",dir);
    return new{dir,report.Failed,report.issues};
}finally{
    File.Delete(observer);
    Selection.activeObject=selected;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(test,true);
    UnityEngine.Object.DestroyImmediate(ink);
}
