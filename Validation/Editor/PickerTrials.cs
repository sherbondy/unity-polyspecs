using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var saved=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||saved.isDirty||string.IsNullOrEmpty(saved.path))
    throw new InvalidOperationException("Use a clean SampleLab scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var asset=ScriptableObject.CreateInstance<InputActionAsset>();
InputActionReference reference=null;
var output=Path.GetFullPath("Builds/Picker-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.8f;
    asset.name="Controls";
    var action=asset.AddActionMap("Flight").AddAction("Launch",InputActionType.Button,
        "<Keyboard>/space",expectedControlLayout:"Button");
    reference=InputActionReference.Create(action);
    var picker=new GameObject("Control").AddComponent<ControlPicker>();
    picker.target=reference;
    new GameObject("Buttons").AddComponent<GuideRebindProbe>().picker=picker;
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.guide.picker",includeAudio=false,
        extension=Path.GetFullPath("Inputs/PickerTrace.js")};
    var r=LensBuild.Build(output,options);
    if(!r.accepted||!r.signatureVerified)return new{r.Failed,r.issues};
    File.WriteAllText("Builds/latest-picker.txt",output);
    return new{dir=output,r.packageBytes,r.methods,r.issues,source=UnityEditor.PackageManager.PackageInfo.FindForAssembly(
        typeof(LensBuild).Assembly).source.ToString()};
}finally{
    SceneManager.SetActiveScene(saved);EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(reference);
    UnityEngine.Object.DestroyImmediate(asset);
}
