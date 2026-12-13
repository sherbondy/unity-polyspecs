using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/Curves-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var probe=new GameObject("Curves").AddComponent<CurveProbe>();
    var weighted=new AnimationCurve(
        new Keyframe(0,.05f,0,1,.1f,.45f),new Keyframe(.5f,1,0,-3,.15f,.15f),new Keyframe(1,-.1f,-.8f,0,.62f,.2f));
    weighted.preWrapMode=WrapMode.PingPong;weighted.postWrapMode=WrapMode.Loop;
    var stepped=new AnimationCurve(new Keyframe(0,.3f,0,float.PositiveInfinity),new Keyframe(.4f,1,0,0),new Keyframe(1,0,0,0));
    var uneven=new AnimationCurve(new Keyframe(-.35f,1,0,0),new Keyframe(.7f,.2f,1,2),new Keyframe(.71f,1,-1,-3),new Keyframe(2,2,.5f,2));
    uneven.preWrapMode=WrapMode.Loop;uneven.postWrapMode=WrapMode.PingPong;
    probe.curves=new[]{weighted,stepped,uneven,AnimationCurve.Linear(.3f,1,1.6f,-1),
        AnimationCurve.EaseInOut(-.45f,-1,.6f,2),AnimationCurve.Constant(0,1,2),new AnimationCurve()};
    probe.ramps=new[]{GradientMode.Blend,GradientMode.Fixed,GradientMode.PerceptualBlend,GradientMode.PerceptualBlend}.Select((mode,i)=>{
        var g=new Gradient{mode=mode,colorSpace=i==3?ColorSpace.Gamma:ColorSpace.Linear};
        g.SetKeys(new[]{new GradientColorKey(new Color(.8f,.1f,.4f),0),new GradientColorKey(new Color(.1f,.8f,.2f),.4f),
            new GradientColorKey(new Color(.35f,.2f,1),1)},new[]{new GradientAlphaKey(.1f,0),new GradientAlphaKey(1,.65f),new GradientAlphaKey(.3f,1)});
        return g;
    }).ToArray();
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.curves",includeAudio=false};
    var report=LensBuild.Build(dir,opts,false);
    if(report.Failed)return new{dir,report.issues};
    // Evaluate each input independently. Unity caches the previous segment
    // on a curve, which can pick the opposite side of a discontinuous loop
    // when approaching its first key from a previous cycle.
    float Isolated(AnimationCurve source,float t){
        var c=new AnimationCurve(source.keys){preWrapMode=source.preWrapMode,postWrapMode=source.postWrapMode};
        return c.Evaluate(t);
    }
    var samples=Enumerable.Range(-97,324).Select(i=>i*.01f).Select(t=>new{
        t,curves=probe.curves.Select(c=>Isolated(c,t)).ToArray(),ramps=probe.ramps.Select(g=>{
            var c=g.Evaluate(t);return new[]{c.r,c.g,c.b,c.a};
        }).ToArray()}).ToArray();
    typeof(CurveProbe).GetMethod("Start",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(probe,null);
    var a=probe.tint;var b=probe.dynamicTint;
    var start=new{probe.sample,probe.weighted,probe.constant,probe.linear,probe.keysAreCopies,
        tint=new[]{a.r,a.g,a.b,a.a},dynamicTint=new[]{b.r,b.g,b.b,b.a}};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{samples,start}));
    File.WriteAllText("Builds/latest-curves.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
}
