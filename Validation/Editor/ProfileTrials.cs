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
var dir=Path.GetFullPath("Builds/Profile-"+Guid.NewGuid().ToString("N"));
var before=RenderTexture.active;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    var probe=new GameObject("Probe").AddComponent<ProfileProbe>();
    // A fresh batch Editor may not have rendered a single frame. Read the
    // active pipeline's settings after Unity actually initialized the asset.
    var rt=RenderTexture.GetTemporary(64,64,24);
    bool initial=UnityEngine.Rendering.GraphicsSettings.useScriptableRenderPipelineBatching;
    try{
        cam.targetTexture=rt;
        cam.Render();
    }finally{
        cam.targetTexture=null;
        RenderTexture.active=before;
        RenderTexture.ReleaseTemporary(rt);
    }
    var active=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline as UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset;
    if(!active||active.useSRPBatcher!=UnityEngine.Rendering.GraphicsSettings.useScriptableRenderPipelineBatching)
        throw new InvalidOperationException("Could not establish the active URP settings after camera rendering.");
    probe.Measure();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    probe.results=null;probe.phase=0;
    var trace=Path.GetFullPath("Builds/profile-proof.js");
    File.WriteAllText(trace,"const profileReference="+json+";\n"+File.ReadAllText("Inputs/ProfileTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.profile",includeAudio=false,profileFrames=true,playerProfile=PolySpecs.Editor.PlayerProfile.Embedded,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-profile.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count,initial,batch=active.useSRPBatcher};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    RenderTexture.active=before;
}
