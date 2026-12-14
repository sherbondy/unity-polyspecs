using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Optics-"+Guid.NewGuid().ToString("N"));
var target=new RenderTexture(960,540,24,RenderTextureFormat.ARGB32){name="View"};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    var lens=new GameObject("Lens").AddComponent<Camera>();
    void ResetLens()
    {
        lens.Reset();
        lens.enabled=false;
        lens.targetTexture=target;
        lens.transform.SetPositionAndRotation(new Vector3(2,1,-3),Quaternion.Euler(9,20,7));
        lens.transform.localScale=Vector3.one;
        lens.nearClipPlane=.25f;lens.farClipPlane=25;
        lens.depth=-2; lens.clearFlags=CameraClearFlags.SolidColor;
        lens.backgroundColor=Color.cyan;
    }
    ResetLens();
    var probe=new GameObject("Probe").AddComponent<OpticsProbe>();
    probe.lens=lens;
    probe.Measure();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    probe.results=null;probe.phase=0;
    ResetLens();
    var trace=Path.GetFullPath("Builds/optics-proof.js");
    File.WriteAllText(trace,"const opticsReference="+json+";\n"+File.ReadAllText("Inputs/OpticsTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.optics",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-optics.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(target);
}
