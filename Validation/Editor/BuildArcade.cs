// Run via Unity Pipeline in the checked-out Playground. Never closes dirty scenes.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
    string.IsNullOrEmpty(SceneManager.GetActiveScene().path))throw new InvalidOperationException("Open one saved scene in Edit Mode.");
var start=SceneManager.GetActiveScene().path;
var samples=new Dictionary<string,string>{
    {"Orbit Foundry","orbit"},
    {"Lantern Trail","trail"},
    {"Cloud Post","post"},
    {"Signal Garden","garden"},
    {"Tidepool","tidepool"},
    {"Prism Relay","prism"},
    {"Hand Lab","handlab"},
    {"Beacon Atlas","beacon"},
    {"Port Shift","port"},
    {"Dusk Rally","rally"},
    {"Glasswing","wing"},
    {"Sky Dial","sky"},
    {"Ferry Desk","desk"},
    {"Pocket Rail","rail"},
    {"Glowbrook","brook"},
    {"Field Notes","field"},
    {"Updraft","updraft"},
    {"Breakwater","breakwater"},
    {"Stride Sync","stride"},
    {"Wind Chimes","chimes"},
    {"Echo Keys","echo"},
    {"Lightwell","well"}
};
var dir=Path.GetFullPath("Builds/Arcade-"+Guid.NewGuid().ToString("N"));
var report=new List<object>();
try{
    foreach(var sample in samples)
    {
        var path="Assets/PolySpecs Arcade/"+sample.Key+"/"+sample.Key+".unity";
        EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
        string slug=sample.Key.ToLowerInvariant().Replace(" ","-");
        var build=LensBuild.Build(Path.Combine(dir,slug),new BuildOptions{packageId="dev.polyspecs."+sample.Value});
        if(!build.accepted||!build.signatureVerified||build.packageBytes>BuildOptions.MaximumBytes)
            throw new InvalidDataException(build.ToJson());
        report.Add(new{slug,build.packageBytes,build.methods,warnings=build.issues.Count});
    }
    File.WriteAllText("Builds/latest-arcade.txt",dir);
    return new{dir,report};
}finally{EditorSceneManager.OpenScene(start,OpenSceneMode.Single);}
