using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var previous = SceneManager.GetActiveScene();
if(!Application.isBatchMode || Application.isPlaying || Application.productName!="Rigs" ||
    !Application.dataPath.EndsWith("/.work/Unity67/Rigs/Assets",StringComparison.Ordinal) ||
    SceneManager.sceneCount!=1 || previous.isDirty || string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a saved, clean stage in the isolated Cinemachine project.");

const string root="Assets/Samples/Cinemachine/6.7.0";
var files=Directory.GetFiles(root,"*.unity",SearchOption.AllDirectories).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
if(files.Length!=20)throw new InvalidOperationException("Import all four groups of Cinemachine 6.7.0 samples.");

// One observer for all neutral captures. A separate set of builds sends
// real input through the public control APIs and the physical game screen.
var runs=files.Select((file,index)=>(file,id:"cameras"+index.ToString("D2"),trace:"Course")).ToList();
foreach(var (source,id,trace) in new[]{
    ("SplitScreenCar","drive","Drive"),("CameraMagnets","magnets","Magnet"),("Split Screen Multiplayer","crew","Crew")})
    runs.Add((files.Single(p=>Path.GetFileNameWithoutExtension(p)==source),id,trace));
var receipts=new Dictionary<string,string>();
var stage=previous.path;
long maxBytes=0;
try
{
    foreach(var (file,id,trace) in runs)
    {
        var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Single);
        if(!scene.IsValid() || scene.isDirty)throw new InvalidOperationException("Check import of "+file);
        var dir=Path.GetFullPath("Builds/"+id+"-"+Guid.NewGuid().ToString("N"));
        var report=LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions {
            managedPackages=new[]{"com.unity.cinemachine","com.unity.splines"},
            mode=BuildMode.Standalone, gameView=true, includeAudio=true,
            packageId="dev.polyspecs.tests."+id, apiUsageFrame=-1,
            extension=Path.GetFullPath("Inputs/"+trace+"Trace.js")
        });
        if(!report.accepted || !report.signatureVerified || report.packageBytes>25000000)
            return new {id,dir,report.issues};
        receipts.Add(id,dir);
        maxBytes=Math.Max(maxBytes,report.packageBytes);
    }
    foreach(var entry in receipts)File.WriteAllText("Builds/latest-"+entry.Key+".txt",entry.Value);
    return new {built=receipts.Count,maxBytes};
}
finally
{
    EditorSceneManager.OpenScene(stage,OpenSceneMode.Single);
}
