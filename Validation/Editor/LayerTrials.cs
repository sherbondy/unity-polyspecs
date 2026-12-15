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
var dir=Path.GetFullPath("Builds/Layers-"+Guid.NewGuid().ToString("N"));
var clips=new[]{new AnimationClip{name="Base"},new AnimationClip{name="Overlay"}};
var asset=ScriptableObject.CreateInstance<TimelineAsset>();asset.name="Layered";
var ping=ScriptableObject.CreateInstance<SignalAsset>();ping.name="Pulse";
var mask=new AvatarMask{name="Tail",transformCount=3};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    mask.SetTransformPath(0,"");mask.SetTransformPath(1,"Tip");mask.SetTransformPath(2,"Tail");
    mask.SetTransformActive(0,true);mask.SetTransformActive(1,false);mask.SetTransformActive(2,true);
    var baseLane=asset.CreateTrack<AnimationTrack>(null,"Move");
    var top=asset.CreateTrack<AnimationTrack>(baseLane,"Override");
    top.applyAvatarMask=true;
    top.avatarMask=mask;
    for(int i=0;i<2;i++){
        float length=i==0?2:1;
        void Line(string path,string property,float from,float to){
            AnimationUtility.SetEditorCurve(clips[i],EditorCurveBinding.FloatCurve(path,typeof(Transform),property),
                AnimationCurve.Linear(0,from,length,to));
        }
        Line("","m_LocalPosition.x",i*.1f,i==0?.3f:-.3f);
        foreach(string child in new[]{"Tip","Tail"}){
            Line(child,"m_LocalPosition.x",-.2f,i==0?.5f:.1f);
            Line(child,"m_LocalScale.y",1,i==0?2:.5f);
        }
        var piece=(i==0?baseLane:top).CreateClip(clips[i]);
        piece.start=i==0?0:.5;
        if(i==1){piece.easeInDuration=.25;piece.easeOutDuration=.25;}
    }
    var bells=asset.CreateTrack<SignalTrack>(null,"Marks");
    var mark=bells.CreateMarker<SignalEmitter>(.75);
    mark.asset=ping;mark.emitOnce=true;mark.retroactive=true;
    LayerProbe Setup(string name){
        var host=new GameObject(name);
        var probe=host.AddComponent<LayerProbe>();
        var d=host.AddComponent<PlayableDirector>();
        var receiver=host.AddComponent<SignalReceiver>();
        var reaction=new UnityEngine.Events.UnityEvent();
        UnityEventTools.AddPersistentListener(reaction,probe.Ring);
        reaction.SetPersistentListenerState(0,UnityEngine.Events.UnityEventCallState.EditorAndRuntime);
        receiver.AddReaction(ping,reaction);
        var rig=new GameObject("Rig");
        rig.transform.SetParent(host.transform,false);
        var animator=rig.AddComponent<Animator>();
        var tip=new GameObject("Tip");var tail=new GameObject("Tail");
        tip.transform.SetParent(rig.transform,false);tail.transform.SetParent(rig.transform,false);
        d.playOnAwake=false;d.playableAsset=asset;d.timeUpdateMode=DirectorUpdateMode.Manual;
        d.SetGenericBinding(baseLane,animator);d.SetGenericBinding(bells,receiver);
        probe.director=d;probe.receiver=receiver;
        probe.rig=rig.transform;probe.tip=tip.transform;probe.tail=tail.transform;
        return probe;
    }
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<64;i++)sample.Update();
    }finally{sample.director.Stop();}
    var json=JsonConvert.SerializeObject(new{sample.values,sample.flags});
    Object.DestroyImmediate(sample.gameObject);
    Setup("Layers");
    var trace=Path.GetFullPath("Builds/layers-proof.js");
    File.WriteAllText("Builds/layers-reference.json",json);
    File.WriteAllText(trace,"const layersReference="+json+";\n"+File.ReadAllText("Inputs/LayerTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.layers",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-layers.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    foreach(var track in asset.GetRootTracks().ToArray())asset.DeleteTrack(track);
    Object.DestroyImmediate(asset);
    Object.DestroyImmediate(ping);
    Object.DestroyImmediate(mask);
    foreach(var clip in clips)Object.DestroyImmediate(clip);
    EditorSceneManager.OpenScene(restore,OpenSceneMode.Single);
}
