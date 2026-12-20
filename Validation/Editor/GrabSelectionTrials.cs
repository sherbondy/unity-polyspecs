using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Stations/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Expected a clean private test project.");
var path=previous.path;
const string source="Assets/SelectionCases/SelectionClient.unity";
string dir=Path.GetFullPath("Builds/SelectionCase-"+Guid.NewGuid().ToString("N"));
if(File.Exists(source)||Directory.Exists(dir))throw new InvalidOperationException("Use an empty folder.");
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    var root=new GameObject("Client");
    var trial=root.AddComponent<SelectionTrial>();
    trial.manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    var host=new GameObject("Socket");
    host.transform.position=new Vector3(.1f,-.05f,.08f);
    host.transform.rotation=Quaternion.Euler(0,12,0);
    var anchor=new GameObject("Attach").transform;
    anchor.SetParent(host.transform,false);
    anchor.localPosition=new Vector3(.02f,.08f,.04f);
    anchor.localRotation=Quaternion.Euler(17,0,0);
    trial.anchor=anchor;
    var socket=trial.socket=host.AddComponent<XRSocketInteractor>();
    socket.attachTransform=anchor;
    socket.keepSelectedTargetValid=true;
    var filter=trial.ranking=new GameObject("Filter").AddComponent<XRTargetFilter>();
    while(filter.evaluatorCount>0)filter.RemoveEvaluatorAt(0);
    var distance=filter.AddEvaluator<XRDistanceEvaluator>();
    distance.maxDistance=3;
    distance.weight=AnimationCurve.EaseInOut(0,.05f,1,1);
    var gaze=filter.AddEvaluator<XRAngleGazeEvaluator>();
    gaze.maxAngle=60;gaze.gazeTransform=camera.transform;
    gaze.weight=AnimationCurve.Linear(0,.15f,1,1);
    socket.startingTargetFilter=filter;
    XRSimpleInteractable Create(string name,Vector3 position){
        var obj=new GameObject(name);
        obj.transform.position=position;
        obj.transform.rotation=Quaternion.Euler(0,30,0);
        var box=obj.AddComponent<BoxCollider>();
        box.size=new Vector3(.26f,.2f,.14f);
        box.center=new Vector3(.04f,0,.04f);
        var component=obj.AddComponent<XRSimpleInteractable>();
        component.colliders.Clear();component.colliders.Add(box);
        component.distanceCalculationMode=XRBaseInteractable.DistanceCalculationMode.ColliderVolume;
        return component;
    }
    trial.first=Create("Near",new Vector3(.25f,.16f,.6f));
    trial.second=Create("Far",new Vector3(-.65f,.05f,1.4f));
    trial.surface=trial.first.GetComponent<BoxCollider>();
    socket.startingSelectedInteractable=trial.first;
    var prop=GameObject.CreatePrimitive(PrimitiveType.Cube);
    prop.name="Prop";prop.transform.localScale=new Vector3(.1f,.1f,.1f);
    prop.transform.position=new Vector3(-.2f,.2f,.75f);
    var body=prop.AddComponent<Rigidbody>();body.useGravity=false;body.isKinematic=true;
    var grab=trial.prop=prop.AddComponent<XRGrabInteractable>();
    grab.attachEaseInTime=0;grab.throwOnDetach=false;grab.useDynamicAttach=true;
    grab.movementType=XRBaseInteractable.MovementType.Instantaneous;
    grab.colliders.Clear();grab.colliders.Add(prop.GetComponent<BoxCollider>());
    grab.selectMode=InteractableSelectMode.Multiple;
    var alt=new GameObject("Other socket");
    trial.support=alt.AddComponent<XRSocketInteractor>();
    trial.support.attachTransform=alt.transform;
    trial.support.keepSelectedTargetValid=true;
    trial.one=new GameObject("Single Hand").AddComponent<XRSingleGrabFreeTransformer>();
    trial.pair=new GameObject("Dual Hand").AddComponent<XRDualGrabFreeTransformer>();
    trial.general=new GameObject("General Grab").AddComponent<XRGeneralGrabTransformer>();
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests.selection",
        extension=Path.GetFullPath("Inputs/SelectionTrace.js"),apiUsageFrame=-1
    });
    int player=-1;
    if(report.accepted&&report.signatureVerified){
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source},locationPathName=dir+"/Selection.app",target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
        File.WriteAllText("Builds/latest-selection.txt",dir);
    }
    return new{dir,player,report.accepted,report.signatureVerified,report.packageBytes,
        issues=report.issues.Where(i=>i.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
}
