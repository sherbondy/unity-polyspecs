using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.InputSystem;
if(EditorApplication.isCompiling||EditorApplication.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new Exception("Close extra scenes and save before testing.");
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/readers-"+Guid.NewGuid().ToString("N"));
var asset=ScriptableObject.CreateInstance<InputActionAsset>();
InputActionReference reference=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.readers",includeAudio=false};
    var probe=new GameObject("Probes").AddComponent<ReaderProbe>();
    probe.direct=new XRInputValueReader<float>("Grip",XRInputValueReader.InputSourceMode.InputAction);
    probe.direct.inputAction=new InputAction("Grip",InputActionType.Value,"<XRHandDevice>{RightHand}/pinchValue");
    var map=asset.AddActionMap("hands");
    var act=map.AddAction("left",InputActionType.Value,"<XRHandDevice>{LeftHand}/pinchValue");
    reference=InputActionReference.Create(act);
    probe.linked=new XRInputValueReader<float>("Left",XRInputValueReader.InputSourceMode.InputActionReference){inputActionReference=reference};
    probe.axis=new XRInputValueReader<Vector2>("Test",XRInputValueReader.InputSourceMode.ManualValue){manualValue=new Vector2(.25f,-.75f)};
    probe.custom=new XRInputValueReader<float>("Custom",XRInputValueReader.InputSourceMode.ObjectReference);
    probe.custom.SetObjectReference(probe);
    probe.button=new XRInputButtonReader{inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue};
    var report=LensBuild.Build(dir,opts,false);
    if(report.Failed)return new{report.Failed,errors=report.issues.Where(i=>i.severity=="error").Take(8).ToList()};
    File.WriteAllText("Builds/latest-readers.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(reference)UnityEngine.Object.DestroyImmediate(reference);
    UnityEngine.Object.DestroyImmediate(asset);
}
