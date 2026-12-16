using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

// These input replays are separate from the passive geometry/motion trace.
// Export the exact same original files that produced the Play Mode taps.
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||
   previous.path!="Assets/Compatibility/Stage.unity"||previous.rootCount!=0||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use the empty compatibility stage.");
string Hash(string path)=>BitConverter.ToString(SHA256.Create().ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
var files=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath).ToArray();
var rows=new List<object>();
foreach(var entry in File.ReadAllLines("Inputs/package-controls.txt")){
    var parts=entry.Split('|');
    var kind=parts[0];
    if(kind!="chat"&&kind!="menu")throw new Exception("Invalid recording.");
    var file=files.Single(p=>Path.GetFileNameWithoutExtension(p)==parts[1]);
    var recording=JObject.Parse(File.ReadAllText("Builds/PackageAudit/"+kind+".control"));
    var source=Hash(file);
    if(recording.Value<string>("source")!=source||recording.Value<string>("kind")!=kind||
       recording.Value<string>("unity")!=Application.unityVersion)throw new Exception("Record the clicks in Play Mode.");
    var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(scene);
        var extension="Builds/PackageAudit/"+kind+"-taps.js";
        File.WriteAllText(extension,File.ReadAllText("Inputs/ControlTrace.js").Replace("null/*InputRecording*/",
            recording.ToString(Newtonsoft.Json.Formatting.None)));
        var opts=new PolySpecs.Editor.BuildOptions {apiUsageFrame=88,packageId="dev.polyspecs.tests.controls"+kind,
            includeAudio=false,extension=Path.GetFullPath(extension)};
        var folder=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
        var report=LensBuild.Build(folder,opts);
        if(!report.accepted||!report.signatureVerified)return new {kind,report.issues};
        File.WriteAllText("Builds/latest-controls"+kind+".txt",folder);
        rows.Add(new{kind,report.packageBytes,report.methods});
    }
    finally{
        SceneManager.SetActiveScene(previous);
        EditorSceneManager.CloseScene(scene,true);
        if(Hash(file)!=source)throw new Exception("Scene changed during export.");
    }
}
return rows;
