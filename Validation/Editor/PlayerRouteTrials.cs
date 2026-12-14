using System;
using System.IO;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;

var prev=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var output=Path.GetFullPath("Builds/Tests/routes-"+Guid.NewGuid().ToString("N"));
var profiles=new List<InputActionAsset>();
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.8f;
    for(int i=0;i<4;i++)profiles.Add(PlayerRouteProbe.Create(i).player.actions);
    var json=File.ReadAllText("Builds/Tests/routes-reference.json");
    var trace=Path.GetFullPath("Builds/routes-proof.js");
    File.WriteAllText(trace,"const routesReference="+json+";\n"+File.ReadAllText("../Validation/Interop/RoutesTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.routes",includeAudio=false,extension=trace};
    var result=LensBuild.Build(output,options);
    if(!result.accepted||!result.signatureVerified)return new{dir=output,result.Failed,result.issues};
    File.WriteAllText(output+"/reference.json",json);
    File.WriteAllText("Builds/latest-routes.txt",output);
    return new{dir=output,result.Failed,result.packageBytes,result.methods,result.issues};
}finally{
    SceneManager.SetActiveScene(prev);EditorSceneManager.CloseScene(scene,true);
    foreach(var profile in profiles)UnityEngine.Object.DestroyImmediate(profile);
}
