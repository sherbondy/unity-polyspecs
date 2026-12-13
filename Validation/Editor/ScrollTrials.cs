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
using System.Collections.Generic;
using UnityEngine.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/scroll-"+Guid.NewGuid().ToString("N"));
var keep=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.scroll",includeAudio=false};
    var parent=new GameObject("Controls",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
    var probe=ScrollSetup.Make(parent);
    parent.GetComponent<Canvas>().worldCamera=cam;
    probe.trace=true;
    var file=Path.GetFullPath("Builds/scroll-reference.json");
    if(!File.Exists(file))return new{error="Run PolySpecs.Checks.ScrollChecks in Play Mode first."};
    var reference=File.ReadAllText(file);
    var rows=Newtonsoft.Json.Linq.JObject.Parse(reference)["cases"];
    if(rows.Count()!=ScrollProbe.Cases||rows.Any(r=>r["values"].Count()!=49))return new{error="Unexpected Play Mode reference."};
    // Only numeric measurements from this test enter the local extension.
    var values=rows.Select(r=>r["values"].Select(v=>Math.Round((double)v,6)).ToArray()).ToArray();
    var input=Path.GetFullPath("Builds/scroll-proof.js");
    File.WriteAllText(input,"const scrollSamples="+JsonConvert.SerializeObject(values)+";\n"+
        File.ReadAllText("../Validation/Interop/ScrollTrace.js"));
    opts.extension=input;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(values));
    File.WriteAllText("Builds/latest-scroll.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
}
