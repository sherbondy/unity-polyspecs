using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var scene=SceneManager.GetActiveScene();
var saved=scene.path;
if(Application.isPlaying||scene.isDirty||SceneManager.sceneCount!=1||string.IsNullOrEmpty(saved))
    throw new InvalidOperationException("Open a saved scene in an idle editor.");
var dir=Path.GetFullPath("Builds/Tests/rail-"+Guid.NewGuid().ToString("N"));
try{
    EditorSceneManager.OpenScene("Assets/PolySpecs Arcade/Pocket Rail/Pocket Rail.unity");
    var opts=new BuildOptions{packageId="dev.polyspecs.rail",includeAudio=false,
        extension=Path.GetFullPath("../Validation/Interop/RailTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-rail.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    EditorSceneManager.OpenScene(saved);
}
