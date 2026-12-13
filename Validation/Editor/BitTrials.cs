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
var dir=Path.GetFullPath("Builds/Tests/bits-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.bits",includeAudio=false};
    var g=new GameObject("BitProbe").AddComponent<BitProbe>();
    g.negative=-6527137746239945831L;g.mask=0x8000000524ffaf91UL;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    typeof(BitProbe).GetMethod("Start",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(g,null);
    var result=new{g.bit,g.order,g.recovered,g.narrowed,g.signedText,g.shifted,g.hex,g.product,g.quotient};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-bits.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
