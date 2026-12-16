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
if(current.isDirty)current=EditorSceneManager.OpenScene(current.path);
var roots=new[]{"Assets"};
var files=AssetDatabase.FindAssets("t:Scene",roots).Select(AssetDatabase.GUIDToAssetPath).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
var entries=File.ReadAllLines("Inputs/package-projects.txt");

string Fingerprint(string path)=>BitConverter.ToString(SHA256.Create().ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
var rows=new List<object>();
foreach(var key in entries.Where(x=>x.Length>0))
{
    var parts=key.Split('|');
    if(parts.Length!=3||parts[0].Length>32||!parts[0].All(x=>x>='a'&&x<='z'||x>='0'&&x<='9'))throw new Exception("Invalid fixture.");
    var id=parts[0];
    var player=parts[2]=="player";
    var stamp=player?"render":"source";
    var directory=Path.GetFullPath(player?"Builds/PlayerAudit":"Builds/PackageAudit");
    Directory.CreateDirectory(directory);
    var file=files.Single(p=>Path.GetFileNameWithoutExtension(p)==parts[1]);
    var expected=Fingerprint(file);
    if(player&&AssetDatabase.GetDependencies(file).Any(p=>AssetDatabase.GetMainAssetTypeAtPath(p)==typeof(AudioClip)))
        throw new Exception("The player validation scene must be silent.");
    if(current.isDirty&&emptyRig&&current.rootCount==0)current=EditorSceneManager.OpenScene(current.path);
    var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    try
    {
        var options=new PolySpecs.Editor.BuildOptions {apiUsageFrame=-1,packageId="dev.polyspecs.tests."+stamp+id,includeAudio=false,runUnityBuild=player};
        var build=player||parts[2]=="build";
        string folder=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
        if(build){
            var recording=File.ReadAllText(Path.Combine(directory,id+".play"));
            var reference=Newtonsoft.Json.Linq.JObject.Parse(recording);
            // Keep the player's original decimal tokens. Re-serializing a
            // parsed double on Mono can shift a recorded time by one ULP.
            string ClockToken(string field,string expression){
                var tokens=System.Text.RegularExpressions.Regex.Matches(recording,
                    "\""+field+"\"\\s*:\\s*("+expression+")");
                if(tokens.Count!=1)throw new Exception("Expected one "+field+" time input.");
                return tokens[0].Groups[1].Value;
            }
            const string number=@"[0-9.eE+\-]+";
            if((string)reference["source"]!=expected||(int)reference["frames"]!=60||(int)reference["rendered"]<60)
                throw new Exception("Record the unmodified Unity scene before export.");
            if((string)reference["boundary"]!="PostLateUpdate"||(string)reference["runner"]!=(player?"Player":"Play Mode")||player&&(int)reference["endFrames"]<60)
                throw new Exception("The recording does not match the requested Unity runner.");
            var epoch=reference["initial"].ToObject<double>();
            var fixedEpoch=reference["fixedEpoch"].ToObject<double>();
            if(!double.IsFinite(epoch)||epoch<0||!double.IsFinite(fixedEpoch)||fixedEpoch<0||fixedEpoch>epoch+1e-6)throw new Exception("Invalid reference clock.");
            var wall=reference["wallClock"].ToObject<double[]>();
            if(wall.Length!=60||wall.Any(t=>!double.IsFinite(t)||t<0)||!wall.SequenceEqual(wall.OrderBy(v=>v))||wall[59]<=wall[0])
                throw new Exception("Incomplete real-time frame input");
            options.extension=Path.Combine(directory,id+"-observer.js");
            File.WriteAllText(options.extension,File.ReadAllText("Inputs/ProjectTrace.js")
                .Replace("false/*MeshStreams*/",reference.Value<bool>("geometry")?"true":"false")
                .Replace("[]/*UnityWall*/",ClockToken("wallClock",@"\[[0-9.eE+,\-]+\]"))
                .Replace("0/*UnityFixed*/",ClockToken("fixedEpoch",number))
                .Replace("0/*UnityClock*/",ClockToken("initial",number)));
        }
        var report=build?LensBuild.Build(folder,options):LensBuild.Analyze(options);
        File.WriteAllText(Path.Combine(directory,id+".json"),report.ToJson());
        var issues=report.issues.Where(i=>i.severity=="error").ToArray();
        var row=new {id,scene=parts[1],source=expected,report.objects,report.methods,errors=issues.Length,
            warnings=report.issues.Count-issues.Length,report.playerPrepared,report.packageBytes,report.accepted,report.signatureVerified};
        File.WriteAllText(Path.Combine(directory,id+".summary"),JsonConvert.SerializeObject(row));
        if(build&&report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-"+stamp+id+".txt",folder);
        rows.Add(new{id,report.objects,report.methods,errors=issues.Length,report.accepted,report.playerPrepared,first=issues.FirstOrDefault()?.message});
    }
    finally
    {
        SceneManager.SetActiveScene(current);EditorSceneManager.CloseScene(scene,true);
        if(Fingerprint(file)!=expected)throw new Exception("Source scene changed during analysis.");
    }
}
return rows;
