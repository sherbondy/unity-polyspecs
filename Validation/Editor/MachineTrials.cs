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
var dir=Path.GetFullPath("Builds/Machine-"+Guid.NewGuid().ToString("N"));
var clips=new[]{new AnimationClip{name="Default"},new AnimationClip{name="Sweep"}};
// In-memory trial objects must not register scene edits in the starting scene.
var baseController=new AnimatorController{name="Position",hideFlags=HideFlags.HideAndDontSave};
var machine=new AnimatorStateMachine{name="Base Layer",hideFlags=HideFlags.HideAndDontSave};
var cases=new[]{
    new AnimatorState{name="Rise",motion=clips[0],hideFlags=HideFlags.HideAndDontSave},
    new AnimatorState{name="Fall",motion=clips[1],hideFlags=HideFlags.HideAndDontSave}
};

try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    for(int i=0;i<2;i++){
        AnimationUtility.SetEditorCurve(clips[i],EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x"),
            AnimationCurve.Linear(0,i==0?0:.4f,i==0?1:2,i==0?.4f:-.4f));
    }
    baseController.parameters=new[]{
        new AnimatorControllerParameter{name="Power",type=AnimatorControllerParameterType.Float,defaultFloat=.25f},
        new AnimatorControllerParameter{name="Count",type=AnimatorControllerParameterType.Int},
        new AnimatorControllerParameter{name="Ready",type=AnimatorControllerParameterType.Bool},
        new AnimatorControllerParameter{name="Open",type=AnimatorControllerParameterType.Trigger}
    };
    machine.states=cases.Select(s=>new ChildAnimatorState{state=s}).ToArray();
    machine.defaultState=cases[0];
    baseController.layers=new[]{new AnimatorControllerLayer{name="Base Layer",stateMachine=machine,defaultWeight=1}};
    MachineProbe Setup(string name){
        var host=new GameObject(name);
        host.AddComponent<Animator>();
        var probe=host.AddComponent<MachineProbe>();
        probe.preset=baseController;
        probe.lift=clips[0];probe.fall=clips[1];
        return probe;
    }
    var sample=Setup("Measurement");
    try{
        sample.Start();
        for(int i=0;i<32;i++)sample.Update();
    }finally{sample.OnDestroy();}
    var json=JsonConvert.SerializeObject(new{sample.flags,sample.values});
    Object.DestroyImmediate(sample.gameObject);
    Setup("Machine");
    var trace=Path.GetFullPath("Builds/machine-proof.js");
    File.WriteAllText("Builds/machine-reference.json",json);
    File.WriteAllText(trace,"const machineReference="+json+";\n"+File.ReadAllText("Inputs/MachineTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.machine",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-machine.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    // Dispose temporary controllers while their test scene is still active.
    if(baseController)Object.DestroyImmediate(baseController);
    Object.DestroyImmediate(machine);
    foreach(var state in cases)Object.DestroyImmediate(state);
    foreach(var asset in clips)Object.DestroyImmediate(asset);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
