using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Palette-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    var host=new GameObject("Measurement");
    var probe=host.AddComponent<PaletteProbe>();
    probe.Start();
    var json=JsonConvert.SerializeObject(new{probe.text,probe.values,probe.checks});
    Object.DestroyImmediate(host);
    var clean=new GameObject("Playback");
    clean.AddComponent<PaletteProbe>();
    var trace=Path.GetFullPath("Builds/palette-proof.js");
    File.WriteAllText("Builds/palette-reference.json",json);
    File.WriteAllText(trace,"const paletteReference="+json+";\n"+File.ReadAllText("Inputs/PaletteTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.palette",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-palette.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
