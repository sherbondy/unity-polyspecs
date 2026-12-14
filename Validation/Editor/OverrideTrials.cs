using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.Animations;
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
var dir=Path.GetFullPath("Builds/Override-"+Guid.NewGuid().ToString("N"));
var clips=new[]{new AnimationClip{name="Default"},new AnimationClip{name="Sweep"}};
var baseController=new AnimatorController{name="Position"};
AnimatorOverrideController alternate=null;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    for(int i=0;i<2;i++){
        AnimationUtility.SetEditorCurve(clips[i],EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x"),
            AnimationCurve.Linear(0,i==0?0:.4f,1,i==0?.12f:-.4f));
    }
    baseController.AddParameter("Speed",AnimatorControllerParameterType.Float);
    baseController.AddLayer("Base Layer");
    var layer=baseController.layers[0];
    var machine=layer.stateMachine;
    var state=machine.AddState("Move");state.motion=clips[0];machine.defaultState=state;
    alternate=new AnimatorOverrideController(baseController){name="Alternate"};
    alternate[clips[0]]=clips[1];
    OverrideProbe Setup(string name){
        var host=new GameObject(name);
        var animator=host.AddComponent<Animator>();
        animator.runtimeAnimatorController=baseController;
        var second=new GameObject("Partner");
        second.transform.SetParent(host.transform,false);
        var probe=host.AddComponent<OverrideProbe>();
        probe.shared=baseController;probe.alternate=alternate;probe.source=clips[0];
        var partner=new GameObject("Twin");
        partner.transform.SetParent(host.transform,false);
        probe.partner=partner.AddComponent<Animator>();
        probe.partner.runtimeAnimatorController=alternate;
        probe.replacement=clips[1];probe.second=second.transform;
        return probe;
    }
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<12;i++)sample.Update();
    }finally{sample.OnDestroy();}
    var json=JsonConvert.SerializeObject(new{sample.checks,sample.positions,sample.state});
    Object.DestroyImmediate(sample.gameObject);
    Setup("Override");
    var trace=Path.GetFullPath("Builds/override-proof.js");
    File.WriteAllText("Builds/override-reference.json",json);
    File.WriteAllText(trace,"const overrideReference="+json+";\n"+File.ReadAllText("Inputs/OverrideTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.overrides",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-overrides.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(alternate)Object.DestroyImmediate(alternate);
    if(baseController)Object.DestroyImmediate(baseController);
    foreach(var asset in clips)Object.DestroyImmediate(asset);
}
