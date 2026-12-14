// The same scene, ray mapping and two direct pokes used by the starter.
using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Open a saved scene in an idle editor.");
var saved=previous.path;
var dir=Path.GetFullPath("Builds/Tests/wing-"+Guid.NewGuid().ToString("N"));
try{
    EditorSceneManager.OpenScene("Assets/PolySpecs Arcade/Glasswing/Glasswing.unity");
    var opts=new BuildOptions{packageId="dev.polyspecs.wing",includeAudio=false,
        extension=Path.GetFullPath("../Validation/Interop/WingTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-wing-trace.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.issues};
}finally{
    EditorSceneManager.OpenScene(saved);
}
