using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/ClipProbe-"+Guid.NewGuid().ToString("N"));
var mask=new AvatarMask{name="Upper",transformCount=2};
mask.SetTransformPath(0,"");mask.SetTransformPath(1,"Marker");
mask.SetTransformActive(0,true);mask.SetTransformActive(1,false);
var clips=new[]{new AnimationClip{name="Up"},new AnimationClip{name="Across"}};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    for(int i=0;i<2;i++){
        var clip=clips[i];
        void Line(string path,string property,float from,float to){
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve(path,typeof(Transform),property),
                AnimationCurve.Linear(0,from,1,to));
        }
        Line("","m_LocalPosition.x",i*.1f,i==0?.3f:-.3f);
        Line("","m_LocalPosition.y",0,i==0?.2f:.5f);
        Line("Marker","m_LocalPosition.x",-.2f,i==0?.6f:.2f);
        Line("Marker","m_LocalScale.y",1,i==0?2:.5f);
        Line("Marker","localEulerAnglesRaw.z",0,i==0?40:-50);
    }
    ClipProbe Setup(string name){
        var host=new GameObject(name);
        var marker=new GameObject("Marker");
        marker.transform.SetParent(host.transform,false);
        host.AddComponent<Animator>();
        var probe=host.AddComponent<ClipProbe>();
        probe.mask=mask;probe.marker=marker.transform;probe.first=clips[0];probe.second=clips[1];
        return probe;
    }
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<32;i++)sample.Update();
        if(!sample.links)throw new Exception("Missing Unity graph connection");
    }finally{sample.OnDestroy();}
    var json=JsonConvert.SerializeObject(sample.result);
    Object.DestroyImmediate(sample.gameObject);
    mask.SetTransformActive(0,true);mask.SetTransformActive(1,false);
    Setup("Movement");
    var trace=Path.GetFullPath("Builds/clip-proof.js");
    File.WriteAllText("Builds/clip-reference.json",json);
    File.WriteAllText(trace,"const clipReference="+json+";\n"+File.ReadAllText("Inputs/ClipTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.clips",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-clips.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,count=192};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(mask);
    foreach(var asset in clips)Object.DestroyImmediate(asset);
}
