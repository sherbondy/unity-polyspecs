using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Lab;
using DefaultPlayables;
using UnityEngine.Playables;
using UnityEngine.Timeline;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    SceneManager.sceneCount!=1||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
// Timeline's track operations register undo even on in-memory assets.
// Keep the saved lab scene out of the editor while authoring the trial.
var restore=previous.path;
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
var dir=Path.GetFullPath("Builds/Tracks-"+Guid.NewGuid().ToString("N"));
var asset=ScriptableObject.CreateInstance<TimelineAsset>();asset.name="Dusk";
var saved=Time.timeScale;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var mood=asset.CreateTrack<LightControlTrack>(null,"Glow");
    var text=asset.CreateTrack<TextSwitcherTrack>(null,"Subtitle");
    var move=asset.CreateTrack<TransformTweenTrack>(null,"Position");
    var speed=asset.CreateTrack<TimeDilationTrack>(null,"Speed");
    var shade=asset.CreateTrack<ScreenFaderTrack>(null,"Shade");
    for(int i=0;i<2;i++){
        var a=mood.CreateClip<LightControlClip>();
        var b=speed.CreateClip<TimeDilationClip>();
        var c=shade.CreateClip<ScreenFaderClip>();
        var words=text.CreateClip<TextSwitcherClip>();
        var path=move.CreateClip<TransformTweenClip>();
        var caption=((TextSwitcherClip)words.asset).template;
        caption.color=i==0?Color.cyan:Color.yellow;
        caption.text=i==0?"Wake":"Drift";caption.fontSize=i==0?38:24;
        var travel=(TransformTweenClip)path.asset;
        travel.template.tweenType=i==0?TransformTweenBehaviour.TweenType.Deceleration:TransformTweenBehaviour.TweenType.Harmonic;
        travel.startLocation=new ExposedReference<Transform>{exposedName="Anchor"+i};
        travel.endLocation=new ExposedReference<Transform>{exposedName="Anchor"+(i+1)};
        foreach(var entry in new[]{a,b,c,words,path}){
            entry.start=.25+i*.75;entry.duration=1.25;
            if(i==0){entry.easeInDuration=.25;entry.blendOutDuration=.5;}
            else{entry.blendInDuration=.5;entry.easeOutDuration=.25;}
        }
        var beam=((LightControlClip)a.asset).template;
        beam.color=i==0?Color.red:Color.green;
        beam.intensity=i==0?.8f:2f;
        beam.range=i==0?4:9;
        beam.bounceIntensity=.5f+i;
        ((TimeDilationClip)b.asset).template.timeScale=i==0?.5f:1.5f;
        ((ScreenFaderClip)c.asset).template.color=i==0?new Color(.1f,.2f,.4f,.8f):new Color(.5f,.2f,.1f,.6f);
    }
    TracksDriver Setup(string name){
        var host=new GameObject(name);
        var driver=host.AddComponent<TracksDriver>();
        var light=new GameObject("Lamp").AddComponent<Light>();
        light.transform.SetParent(host.transform,false);
        light.transform.localPosition=new Vector3(.1f,.1f,-.4f);
        light.type=LightType.Point;
        light.intensity=.6f;
        light.bounceIntensity=.75f;
        light.range=2;
        light.color=new Color(.1f,.5f,.8f);
        var ui=new GameObject("Sky",typeof(RectTransform),typeof(Canvas));
        ui.transform.SetParent(host.transform,false);
        var canvas=ui.GetComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=cam;
        var rect=(RectTransform)ui.transform;
        rect.sizeDelta=new Vector2(500,250);
        rect.localScale=Vector3.one*.001f;
        rect.localPosition=Vector3.forward*.1f;
        var image=new GameObject("Tint",typeof(RectTransform),typeof(CanvasRenderer),typeof(Image)).GetComponent<Image>();
        image.transform.SetParent(ui.transform,false);
        image.rectTransform.sizeDelta=rect.sizeDelta;
        image.color=new Color(.2f,.3f,.9f,.5f);
        var label=new GameObject("Caption",typeof(RectTransform),typeof(CanvasRenderer),typeof(Text)).GetComponent<Text>();
        label.transform.SetParent(ui.transform,false);
        label.rectTransform.sizeDelta=rect.sizeDelta;
        label.color=Color.white;label.fontSize=22;label.text="Rest";
        label.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        label.alignment=TextAnchor.MiddleCenter;
        var beacon=GameObject.CreatePrimitive(PrimitiveType.Cube).transform;
        beacon.SetParent(host.transform,false);
        beacon.name="Beacon";beacon.localScale=Vector3.one*.045f;
        var d=host.AddComponent<PlayableDirector>();
        d.playOnAwake=false;d.timeUpdateMode=DirectorUpdateMode.Manual;
        d.playableAsset=asset;
        d.SetGenericBinding(mood,light);
        d.SetGenericBinding(shade,image);
        for(int i=0;i<3;i++){
            var point=new GameObject("Anchor"+i).transform;
            point.SetParent(host.transform,false);
            point.position=new Vector3(.2f*(i-1),i==1?.17f:-.17f,.01f*i);
            point.rotation=Quaternion.Euler(i*10f,i*30f,-i*10f);
            d.SetReferenceValue("Anchor"+i,point);
        }
        d.SetGenericBinding(text,label);d.SetGenericBinding(move,beacon);
        driver.label=label;driver.beacon=beacon;
        driver.director=d;driver.lamp=light;driver.panel=image;
        return driver;
    }
    var frames=new List<float[]>();
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<82;i++){sample.Update();frames.Add((float[])sample.row.Clone());}
    }finally{sample.director.Stop();}
    // A stopped graph can still invoke OnGraphStop on the next editor update.
    // Keep the measured bindings alive until Unity drains those callbacks.
    var retired=EditorSceneManager.NewPreviewScene();
    try{
        SceneManager.MoveGameObjectToScene(sample.gameObject,retired);
    }finally{
        int updates=0;
        void Cleanup(){
            if(++updates<6)return;
            EditorApplication.update-=Cleanup;
            if(retired.IsValid()&&EditorSceneManager.IsPreviewScene(retired))EditorSceneManager.ClosePreviewScene(retired);
        }
        EditorApplication.update+=Cleanup;
    }
    Time.timeScale=saved;
    Setup("Tracks");
    var json=JsonConvert.SerializeObject(frames);
    var trace=Path.GetFullPath("Builds/tracks-proof.js");
    File.WriteAllText("Builds/tracks-reference.json",json);
    File.WriteAllText(trace,"const tracksReference="+json+";\n"+File.ReadAllText("Inputs/TracksTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.tracks",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-tracks.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,frames=frames.Count};
}finally{
    Time.timeScale=saved;
    foreach(var track in asset.GetRootTracks().ToArray())asset.DeleteTrack(track);
    Object.DestroyImmediate(asset);
    EditorSceneManager.OpenScene(restore,OpenSceneMode.Single);
}
