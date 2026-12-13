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

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/noise-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.noise",includeAudio=false};

    new GameObject("Noise").AddComponent<NoiseProbe>();
    var report=LensBuild.Build(dir,opts);
    if(!report.Failed){
        var rng=new System.Random(98427);
        var points=Enumerable.Range(0,8192).Select(i=>{
            float x=1024*(float)rng.NextDouble()-420,y=867*(float)rng.NextDouble()-200;
            return new[]{(double)x,(double)y,(double)Mathf.PerlinNoise(x,y),(double)Mathf.PerlinNoise1D(x)};
        });
        var reference=new{points,plane=Mathf.PerlinNoise(43.875f,-18.25f),line=Mathf.PerlinNoise1D(-99.125f)};
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    }
    File.WriteAllText("Builds/latest-noise.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
