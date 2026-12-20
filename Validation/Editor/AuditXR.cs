// Run in Edit Mode in an isolated project with these Unity samples installed.
// Analyze original scenes. No samples are saved or distributed by this test.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Newtonsoft.Json;
if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Open a disposable project in Edit Mode with a single clean scene.");
// Identify the package Unity actually resolved, even for two release
// candidates with the same version. Local project paths stay private.
var package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(LensBuild).Assembly);
if(package==null||package.name!="com.polyspecs.bridge")throw new InvalidOperationException("Verify the bridge package.");
var bindingFile=Path.Combine(package.resolvedPath,"Runtime~","bindings.json");
string digest;
using(var algorithm=System.Security.Cryptography.SHA256.Create())
    digest=BitConverter.ToString(algorithm.ComputeHash(File.ReadAllBytes(bindingFile))).Replace("-","").ToLowerInvariant();
var sdk=new{release=package.version,bindings=digest};
var root="Assets/Samples/";
var projects=new[]{
    "XR Hands/1.10.0/HandVisualizer/HandVisualizer",
    "XR Hands/1.10.0/Gestures/HandGestures",
    "XR Interaction Toolkit/3.7.0/Starter Assets/DemoScene",
    "XR Interaction Toolkit/3.7.0/Hands Interaction Demo/HandsDemoScene",
    "XR Interaction Toolkit/3.7.0/World Space UI/DemoScene",
    "XR Interaction Toolkit/3.7.0/Spatial Keyboard/KeyboardDemo"
};
var original=SceneManager.GetActiveScene().path;
var dir="Builds/XR-Survey-"+Guid.NewGuid().ToString("N");
var list=new List<object>();
Directory.CreateDirectory(dir);
try{
    foreach(var project in projects){
        string path=root+project+".unity";
        if(!File.Exists(path))continue;
        var scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
        var components=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Component>(true)).ToArray();
        var types=components.Where(c=>c).Select(c=>c.GetType().Name).GroupBy(x=>x).ToDictionary(x=>x.Key,x=>x.Count());
        var groups=components.OfType<XRInteractionGroup>().Select(c=>new{c.name,members=c.startingGroupMembers.Select(m=>m?m.name+" "+m.GetType().Name:null).ToArray()}).ToArray();
        var inputs=components.OfType<XRBaseInteractor>().Select(c=>new{c.name,interactor=c.GetType().Name,hand=c.handedness.ToString(),c.enabled,active=c.gameObject.activeInHierarchy}).ToArray();
        var test=LensBuild.Analyze(new BuildOptions());
        var result=new{project,missing=components.Count(c=>!c),test.objects,test.meshes,test.scripts,test.methods,
            errors=test.issues.Count(i=>i.severity=="error"),warnings=test.issues.Count(i=>i.severity=="warning"),
            diagnostics=test.issues.GroupBy(i=>i.code).OrderBy(g=>g.Key).ToDictionary(g=>g.Key,g=>g.Count())};
        list.Add(result);
        var file=dir+"/"+project.Split('/')[2]+".json";
        File.WriteAllText(file,JsonConvert.SerializeObject(new{result,groups,inputs,types,test.issues},Formatting.Indented));
    }
    File.WriteAllText(dir+"/results.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,sdk,results=list},Formatting.Indented));
    File.WriteAllText("Builds/latest-xr-survey.txt",Path.GetFullPath(dir));
    return new{dir,scenes=list.Count};
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
}
