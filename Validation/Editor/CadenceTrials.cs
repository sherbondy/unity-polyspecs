// Use only in a clean Playground editor. Each exported control contains
// one cube and a camera. The second control also tracks both hands.
using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.XR;
using BuildOptions=PolySpecs.Editor.BuildOptions;
var saved=SceneManager.GetActiveScene();
if(Application.isPlaying||SceneManager.sceneCount!=1||saved.isDirty||string.IsNullOrEmpty(saved.path))
    throw new InvalidOperationException("Open one saved scene in Edit Mode.");
var original=saved.path;
var dir=Path.GetFullPath("Builds/Cadence-"+Guid.NewGuid().ToString("N"));
var results=new System.Collections.Generic.List<object>();
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var camera=new GameObject("Orbit camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position=Vector3.back*2;
    camera.gameObject.AddComponent<PolyVolume>().centimetersPerUnit=25;
    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    UnityEngine.Object.DestroyImmediate(cube.GetComponent<Collider>());
    foreach(var name in new[]{"cube","hands"}){
        if(name=="hands")new GameObject("Tracked hands").AddComponent<PolyHands>();
        var run=LensBuild.Build(Path.Combine(dir,name),new BuildOptions{
            packageId="dev.polyspecs.tests.cadence"+name,
            recordFrameIntervals=true,
            extension=Path.GetFullPath("AgentScripts/CadenceTrace.js")
        });
        if(!run.accepted||!run.signatureVerified||run.packageBytes>BuildOptions.MaximumBytes)
            throw new InvalidDataException(run.ToJson());
        results.Add(new{name,run.packageBytes,run.objects,run.triangles,run.nativeBytes});
    }
    File.WriteAllText("Builds/latest-cadence.txt",dir);
    return new{dir,results};
}finally{EditorSceneManager.OpenScene(original,OpenSceneMode.Single);}
