using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using UnityEngine.InputSystem;

var prev=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Tests/remap-"+Guid.NewGuid().ToString("N"));
var profile=ControlMapProbe.CreateProfile();
try{
    var eye=new GameObject("Eye").AddComponent<Camera>();
    eye.tag="MainCamera";eye.transform.position=Vector3.back*1.6f;
    var go=new GameObject("Bindings");
    go.AddComponent<ControlMapProbe>().profile=profile;
    var json=File.ReadAllText("Builds/Tests/remap-reference.json");
    var trace=Path.GetFullPath("Builds/remap-proof.js");
    File.WriteAllText(trace,"const remapReference="+json+";\n"+File.ReadAllText("../Validation/Interop/RemapTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.remap",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted||!result.signatureVerified)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-remap.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.methods,result.issues};
}finally{
    SceneManager.SetActiveScene(prev);EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(profile);
}
