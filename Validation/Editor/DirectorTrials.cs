using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Playables;
using UnityEngine.Timeline;
using UnityEditor;
using UnityEditor.Events;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(SceneManager.sceneCount!=1||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
// Timeline's track operations register undo even on in-memory assets.
// Keep the saved lab scene out of the editor while authoring the trial.
var restore=previous.path;
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
var dir=Path.GetFullPath("Builds/Director-"+Guid.NewGuid().ToString("N"));
var clips=new[]{new AnimationClip{name="Rise"},new AnimationClip{name="Return"}};
var asset=ScriptableObject.CreateInstance<TimelineAsset>();asset.name="Marker";
var ping=ScriptableObject.CreateInstance<SignalAsset>();ping.name="Beat";
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    var lane=asset.CreateTrack<AnimationTrack>(null,"Motion");
    for(int i=0;i<2;i++){
        AnimationUtility.SetEditorCurve(clips[i],EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x"),
            AnimationCurve.Linear(0,i==0?0:.4f,2,i==0?.8f:-.6f));
        var shot=lane.CreateClip(clips[i]);shot.start=i==0?.25:1;shot.duration=1;
        shot.timeScale=i==0?.5:1.5;shot.clipIn=i==0?.5:.125;
    }
    var activeTrack=asset.CreateTrack<ActivationTrack>(null,"Presence");
    var show=activeTrack.CreateDefaultClip();show.start=.5;show.duration=.875;
    var signalTrack=asset.CreateTrack<SignalTrack>(null,"Event");
    var mark=signalTrack.CreateMarker<SignalEmitter>(.75);
    mark.asset=ping;
    var another=signalTrack.CreateMarker<SignalEmitter>(1.5);
    another.asset=ping;another.emitOnce=true;
    DirectorProbe Setup(string name){
        var host=new GameObject(name);
        var probe=host.AddComponent<DirectorProbe>();
        var director=host.AddComponent<PlayableDirector>();
        var receiver=host.AddComponent<SignalReceiver>();
        var reaction=new UnityEngine.Events.UnityEvent();
        UnityEventTools.AddPersistentListener(reaction,probe.Pulse);
        receiver.AddReaction(ping,reaction);
        var rig=new GameObject("Rig");
        rig.transform.SetParent(host.transform,false);
        var animator=rig.AddComponent<Animator>();
        var light=new GameObject("Light");
        light.transform.SetParent(host.transform,false);
        light.SetActive(false);
        director.playOnAwake=false;
        director.playableAsset=asset;
        director.timeUpdateMode=DirectorUpdateMode.Manual;
        director.SetGenericBinding(lane,animator);
        director.SetGenericBinding(activeTrack,light);
        director.SetGenericBinding(signalTrack,receiver);
        probe.director=director;probe.item=light;probe.animated=animator;
        return probe;
    }
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<36;i++)sample.Update();
    }finally{sample.director.Stop();}
    var json=JsonConvert.SerializeObject(new{sample.observed,sample.values});
    Object.DestroyImmediate(sample.gameObject);
    Setup("Show");
    var trace=Path.GetFullPath("Builds/director-proof.js");
    File.WriteAllText("Builds/director-reference.json",json);
    File.WriteAllText(trace,"const directorReference="+json+";\n"+File.ReadAllText("Inputs/DirectorTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.director",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-director.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    foreach(var lane in asset.GetRootTracks().ToArray())asset.DeleteTrack(lane);
    Object.DestroyImmediate(asset);
    Object.DestroyImmediate(ping);
    foreach(var assetClip in clips)Object.DestroyImmediate(assetClip);
    EditorSceneManager.OpenScene(restore,OpenSceneMode.Single);
}
