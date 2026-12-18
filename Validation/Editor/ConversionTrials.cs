// Put ConversionTrial.cs under Assets and ConversionTrace.js in AgentScripts.
// Run in a clean Unity 6.7 project with the three installed SDK archives.
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Newtonsoft.Json;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/Conversion-"+Guid.NewGuid().ToString("N"));
var extension=path+".js";
try
{
    var probe=new GameObject("Reference").AddComponent<ConversionTrial>();
    probe.Start();
    if(probe.count!=58)throw new InvalidOperationException("Incomplete Editor comparison");
    var reference=JsonConvert.SerializeObject(new{unity=Application.unityVersion,probe.scalars,probe.cells,probe.hashes});
    UnityEngine.Object.DestroyImmediate(probe.gameObject);
    var camera=new GameObject("Viewer").AddComponent<Camera>();
    camera.tag="MainCamera";
    new GameObject("Coordinates").AddComponent<ConversionTrial>();
    File.WriteAllText(extension,"const conversionReference="+reference+";\n"+File.ReadAllText("AgentScripts/ConversionTrace.js"));
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.conversion",includeBuildScenes=false,includeAudio=false,
        apiUsageFrame=15,extension=extension};
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified)
        return new{error="Lens",issues=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(9).ToArray()};
    File.WriteAllText(Path.Combine(path,"reference.json"),reference);
    File.WriteAllText("Builds/latest-conversion.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified};
}
finally
{
    if(File.Exists(extension))File.Delete(extension);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
