// Optional validation export from Playground. Only the test controller and
// timestamp logging differ from the normal Updraft game build.
using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var original=SceneManager.GetActiveScene();
if(Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||string.IsNullOrEmpty(original.path))
    throw new InvalidOperationException("Open one saved scene in Edit Mode.");
string path=original.path;
var dir=Path.GetFullPath("Builds/Intervals-"+Guid.NewGuid().ToString("N"));
try{
    EditorSceneManager.OpenScene("Assets/PolySpecs Arcade/Updraft/Updraft.unity",OpenSceneMode.Single);
    var run=LensBuild.Build(dir,new BuildOptions{
        packageId="dev.polyspecs.tests.intervals",
        recordFrameIntervals=true,
        extension=Path.GetFullPath("AgentScripts/UpdraftTrace.js")
    });
    if(!run.accepted||!run.signatureVerified||run.packageBytes>BuildOptions.MaximumBytes)
        throw new InvalidDataException(run.ToJson());
    File.WriteAllText("Builds/latest-intervals.txt",dir);
    return new{dir,run.packageBytes,run.signatureVerified,run.methods};
}finally{EditorSceneManager.OpenScene(path,OpenSceneMode.Single);}
