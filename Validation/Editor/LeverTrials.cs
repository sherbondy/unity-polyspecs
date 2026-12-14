using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Playables;
using UnityEngine.Timeline;
using UnityEditor;
using UnityEditor.Events;
using UnityEditor.SceneManagement;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.InputSystem;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Lever-"+Guid.NewGuid().ToString("N"));
var clip=new AnimationClip{name="Sweep"};
var asset=ScriptableObject.CreateInstance<TimelineAsset>();asset.name="Lever";
var signal=ScriptableObject.CreateInstance<SignalAsset>();signal.name="Threshold";
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    new GameObject("Manager").AddComponent<XRInteractionManager>();
    var ray=new GameObject("Right ray").AddComponent<XRRayInteractor>();
    ray.handedness=InteractorHandedness.Right;
    ray.maxRaycastDistance=5;
    ray.selectInput=new XRInputButtonReader{
        inputSourceMode=XRInputButtonReader.InputSourceMode.InputAction,
        inputActionPerformed=new InputAction("Select",InputActionType.Button,"<XRHandDevice>{RightHand}/pinchTouched")};
    ray.activateInput=new XRInputButtonReader{
        inputSourceMode=XRInputButtonReader.InputSourceMode.InputAction,
        inputActionPerformed=new InputAction("Pinch",InputActionType.Button,"<XRHandDevice>{RightHand}/pinchTouched"),
        inputActionValue=new InputAction("Grip",InputActionType.Value,"<XRHandDevice>{RightHand}/pinchValue")};
    GameObject Box(string name,Vector3 position,float size){
        var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name=name;go.transform.position=position;go.transform.localScale=Vector3.one*size;
        return go;
    }
    var button=Box("Button",Vector3.forward,.2f);
    button.AddComponent<XRSimpleInteractable>();
    var script=button.AddComponent<InteractionAnimator>();
    var rig=Box("Slider",new Vector3(0,.2f,1),.08f).AddComponent<Animator>();
    var window=Box("Window",new Vector3(-.2f,.2f,1),.06f);
    var crossing=Box("Crossing",new Vector3(-.2f,0,1),.06f);
    crossing.SetActive(false);
    window.SetActive(false);
    var channel=asset.CreateTrack<AnimationTrack>(null,"Motion");
    AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x"),
        AnimationCurve.Linear(0,0,1,.4f));
    channel.CreateClip(clip);
    var presence=asset.CreateTrack<ActivationTrack>(null,"Window");
    presence.postPlaybackState=ActivationTrack.PostPlaybackState.Revert;
    var on=presence.CreateDefaultClip();on.start=.45;on.duration=.35;
    var events=asset.CreateTrack<SignalTrack>(null,"Events");
    var mark=events.CreateMarker<SignalEmitter>(.5);
    mark.asset=signal;
    var director=new GameObject("Timeline").AddComponent<PlayableDirector>();
    var receiver=director.gameObject.AddComponent<SignalReceiver>();
    var reaction=new UnityEngine.Events.UnityEvent();
    UnityEventTools.AddBoolPersistentListener(reaction,crossing.SetActive,true);
    receiver.AddReaction(signal,reaction);
    director.playOnAwake=false;director.playableAsset=asset;
    director.timeUpdateMode=DirectorUpdateMode.GameTime;
    director.SetGenericBinding(channel,rig);
    director.SetGenericBinding(presence,window);
    director.SetGenericBinding(events,receiver);
    var settings=new SerializedObject(script);
    settings.FindProperty("m_ToAnimate").objectReferenceValue=director;
    settings.ApplyModifiedPropertiesWithoutUndo();
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.lever",includeAudio=false,
        extension=Path.GetFullPath("Inputs/LeverTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json","{}");
    File.WriteAllText("Builds/latest-lever.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    foreach(var track in asset.GetRootTracks().ToArray())asset.DeleteTrack(track);
    Object.DestroyImmediate(asset);
    Object.DestroyImmediate(signal);
    Object.DestroyImmediate(clip);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
