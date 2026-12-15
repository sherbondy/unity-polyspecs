using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

// Original installed scenes only. Open additively and never write the asset,
// modify scripts, save a converted prefab or change the build settings.
var current=SceneManager.GetActiveScene();
// URP can mark the empty rig dirty after an additive scene closes. It is
// never exported, saved or reloaded here. Guard any scene with user data.
bool emptyRig=current.path=="Assets/Compatibility/Stage.unity"&&current.rootCount==0;
if(!Application.isBatchMode||Application.isPlaying||current.isDirty&&!emptyRig||SceneManager.sceneCount!=1||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use the clean CompatLab project.");
var roots=new[]{"Assets"};
var files=AssetDatabase.FindAssets("t:Scene",roots).Select(AssetDatabase.GUIDToAssetPath).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
var entries=File.ReadAllLines("Inputs/package-projects.txt");
var directory=Path.GetFullPath("Builds/PackageAudit");
Directory.CreateDirectory(directory);
string Fingerprint(string path)=>BitConverter.ToString(SHA256.Create().ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
var rows=new List<object>();
foreach(var key in entries.Where(x=>x.Length>0))
{
    var parts=key.Split('|');
    if(parts.Length!=3||parts[0].Length>32||!parts[0].All(x=>x>='a'&&x<='z'||x>='0'&&x<='9'))throw new Exception("Invalid fixture.");
    var id=parts[0];
    var file=files.Single(p=>Path.GetFileNameWithoutExtension(p)==parts[1]);
    var expected=Fingerprint(file);
    var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    try
    {
        var options=new PolySpecs.Editor.BuildOptions {packageId="dev.polyspecs.tests.source"+id,includeAudio=false};
        var build=parts[2]=="build";
        string folder=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
        if(build){
            var reference=Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(Path.Combine(directory,id+".play")));
            if((string)reference["source"]!=expected||(int)reference["frames"]!=60||(int)reference["rendered"]<60)
                throw new Exception("Run the unmodified scene in Play Mode before export.");
            var epoch=reference["initial"].ToObject<double>();
            var fixedEpoch=reference["fixedEpoch"].ToObject<double>();
            if(!double.IsFinite(epoch)||epoch<0||!double.IsFinite(fixedEpoch)||fixedEpoch<0||fixedEpoch>epoch+1e-6)throw new Exception("Invalid reference clock.");
            options.extension=Path.Combine(directory,id+"-observer.js");
            File.WriteAllText(options.extension,File.ReadAllText("Inputs/ProjectTrace.js")
                .Replace("false/*MeshStreams*/",reference.Value<bool>("geometry")?"true":"false")
                .Replace("0/*UnityFixed*/",fixedEpoch.ToString("R",System.Globalization.CultureInfo.InvariantCulture))
                .Replace("0/*UnityClock*/",epoch.ToString("R",System.Globalization.CultureInfo.InvariantCulture)));
        }
        var report=build?LensBuild.Build(folder,options):LensBuild.Analyze(options);
        File.WriteAllText(Path.Combine(directory,id+".json"),report.ToJson());
        var issues=report.issues.Where(i=>i.severity=="error").ToArray();
        var row=new {id,scene=parts[1],source=expected,report.objects,report.methods,errors=issues.Length,
            warnings=report.issues.Count-issues.Length,report.packageBytes,report.accepted,report.signatureVerified};
        File.WriteAllText(Path.Combine(directory,id+".summary"),JsonConvert.SerializeObject(row));
        if(build&&report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-source"+id+".txt",folder);
        rows.Add(new{id,report.objects,report.methods,errors=issues.Length,report.accepted});
    }
    finally
    {
        SceneManager.SetActiveScene(current);EditorSceneManager.CloseScene(scene,true);
        if(Fingerprint(file)!=expected)throw new Exception("Source scene changed during analysis.");
    }
}
return rows;
