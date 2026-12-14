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
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.InputSystem;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Pose-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    new GameObject("Manager").AddComponent<XRInteractionManager>();
    PoseProbe Setup(string name){
        var host=new GameObject(name);
        var lamp=host.AddComponent<Light>();
        var probe=host.AddComponent<PoseProbe>();
        host.AddComponent<BoxCollider>();
        host.AddComponent<XRSimpleInteractable>();
        var ray=new GameObject("Ray").AddComponent<XRRayInteractor>();
        ray.handedness=InteractorHandedness.Right;
        ray.selectInput=new XRInputButtonReader{
            inputSourceMode=XRInputButtonReader.InputSourceMode.InputAction,
            inputActionPerformed=new InputAction("Select",InputActionType.Button,"<XRHandDevice>{RightHand}/pinchTouched")};
        ray.transform.SetParent(host.transform,false);
        probe.lamp=lamp;probe.hand=ray.gameObject;
        return probe;
    }
    var probe=Setup("Measurement");
    probe.Start();
    var json=JsonConvert.SerializeObject(new{probe.flags,probe.values});
    Object.DestroyImmediate(probe.gameObject);
    Setup("Playback");
    var trace=Path.GetFullPath("Builds/pose-proof.js");
    File.WriteAllText("Builds/pose-reference.json",json);
    File.WriteAllText(trace,"const poseReference="+json+";\n"+File.ReadAllText("Inputs/PoseTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.pose",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-pose.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
