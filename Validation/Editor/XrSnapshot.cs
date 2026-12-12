using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.XR.Editor;
using PolySpecs.XR;
using System.IO;
var active=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var folder=Path.GetFullPath("Builds/Tests/Xri-"+System.Guid.NewGuid().ToString("N"));
try{
    var camera=new GameObject("Main Camera",typeof(Camera));camera.tag="MainCamera";
    XrSetup.AddRig();
    var piece=GameObject.CreatePrimitive(PrimitiveType.Cube);
    piece.name="Sample grab";
    piece.transform.position=new Vector3(0,0,1);
    piece.transform.localScale=Vector3.one*.16f;
    var grab=XrSetup.ConfigureGrab(piece);
    var report=LensBuild.Build(folder,new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.interaction"},true);
    return new {folder,report.packageBytes,report.accepted,report.issues,report.objects,report.methods,grab.trackScale};
}finally{
    SceneManager.SetActiveScene(active);EditorSceneManager.CloseScene(scene,true);
}
