using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active=SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || active.isDirty || SceneManager.sceneCount!=1 ||
    Directory.GetParent(Application.dataPath).Name!="CompatLab")
    throw new Exception("Use a clean private CompatLab project.");
var available=new[]{"Atlas","Flight","AsyncFlow","Signals","Prism","Hops","Badges","Gait","Ticker","Pipeline","Dispatch","Panels","Widgets","Focus","Detail","Channels","Catalog","Curves","Ribbons","Streams","Batch","Buffers","Reach","Timeline","Async","Letter","Numbers","AvatarDummy","AvatarPilot","AvatarTeddy","MuscleDummy","MusclePilot","MuscleTeddy","SlopeDummy","SlopePilot","SlopeTeddy"};
var path="Inputs/package-trial.txt";
var instructions=File.ReadAllText(path).Trim().Split(' ');
var build=instructions[0]=="build";
if(!build && instructions[0]!="analyze")throw new Exception("Use analyze or build.");
var output = new List<object>();
foreach(string key in instructions.Skip(1))
{
    if(!available.Contains(key))throw new Exception("Unexpected test case.");
    var scene=EditorSceneManager.OpenScene("Assets/Compatibility/"+key+".unity",OpenSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    try
    {
        var id=key.ToLowerInvariant();
        var options=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1, packageId="dev.polyspecs.tests.pkg"+id, includeAudio=false,
            extension=Path.GetFullPath("Inputs/PackageTrace.js") };
        if(key=="Async")options.webOrigins="https://polyspecs.dev";
        if(key=="Numbers"&&build){
            var reference=Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText("Builds/reference-"+id+".json"));
            double epoch=reference["epoch"].ToObject<double>();
            if(!double.IsFinite(epoch)||epoch<0)throw new InvalidOperationException("Invalid test clock");
            var trace=Path.GetFullPath("Inputs/ClockedObservation.js");
            File.WriteAllText(trace,File.ReadAllText(options.extension).Replace("0/*UnityClock*/",
                epoch.ToString("R",System.Globalization.CultureInfo.InvariantCulture)));
            options.extension=trace;
        }
        if(key=="Letter"){
            string trace=Path.GetFullPath("Inputs/GlyphObservation.js");
            File.WriteAllText(trace,File.ReadAllText(options.extension)+"\n"+File.ReadAllText("Inputs/GlyphTrace.js"));
            options.extension=trace;
        }
        string folder=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
        var report=build ? LensBuild.Build(folder,options) : LensBuild.Analyze(options);
        var errors=report.issues.Where(i=>i.severity=="error").ToArray();
        File.WriteAllText("Builds/review-"+id+".json",report.ToJson());
        if(build && report.accepted && report.signatureVerified)
            File.WriteAllText("Builds/latest-pkg"+id+".txt",folder);
        output.Add(new{key,report.methods,report.managedMethods,report.packageBytes,report.accepted,
            errors=errors.Length,first=errors.Take(2).Select(i=>i.code+" "+i.message).ToArray()});
    }
    finally {SceneManager.SetActiveScene(active);EditorSceneManager.CloseScene(scene,true);}
}
return output;
