// Run with EntityTrial.cs under Assets and EntityTrace.js in AgentScripts.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/Entity-"+Guid.NewGuid().ToString("N"));
try
{
    var camera=new GameObject("Viewer").AddComponent<Camera>();
    camera.tag="MainCamera";
    var sample=new GameObject("Directory").AddComponent<EntityTrial>();
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.entity",includeBuildScenes=false,includeAudio=false,apiUsageFrame=15,
        extension=Path.GetFullPath("AgentScripts/EntityTrace.js")};
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified)
        return new{error="Lens",issues=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(9).ToArray()};
    // Run the same script in the Editor, after export. Only compare stable
    // values. Object handles are process-local and need not be identical.
    typeof(EntityTrial).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(sample,null);
    if(sample.summary!="Ready")throw new InvalidOperationException("Incomplete Editor checks");
    var reference=new{unity=Application.unityVersion,sample.checks,sample.summary,
        consistent=sample.objectHash==sample.keyHash,sample.alternateHash,
        sample.written,sample.hexadecimal,sample.formatted};
    File.WriteAllText(Path.Combine(path,"reference.json"),Newtonsoft.Json.JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-entity.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified};
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
