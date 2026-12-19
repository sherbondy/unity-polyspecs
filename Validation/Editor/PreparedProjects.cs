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
var game=File.ReadAllLines("Inputs/project-reference.txt").Where(s=>!string.IsNullOrWhiteSpace(s))
    .Select(line=>line.Split('|')).ToArray();
if(game.Any(x=>x.Length!=3||!System.Text.RegularExpressions.Regex.IsMatch(x[0],"^[a-z0-9]{1,32}$")))
    throw new Exception("Check the player scene catalog.");
var paths=game.Select(e=>files.Single(p=>Path.GetFileNameWithoutExtension(p)==e[1])).ToArray();
if(game.Select(e=>e[0]).Distinct().Count()!=game.Length||paths.Length<2||paths.Distinct().Count()!=paths.Length)throw new Exception("Choose distinct game scenes.");
string Fingerprint(string path){
    using var hash=SHA256.Create();
    using var stream=File.OpenRead(path);
    return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
}
var before=paths.Select(Fingerprint).ToArray();
var directory=Path.GetFullPath("Builds/PlayerAudit");
// Bind every export to the same ordered set of unmodified game scenes.
for(int i=0;i<paths.Length;i++)
{
    var item=game[i];
    var reference=Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(Path.Combine(directory,item[0]+".play")));
    if((string)reference["source"]!=before[i]||(string)reference["runner"]!="Player"||
        (string)reference["unity"]!=Application.unityVersion||(string)reference["graphics"]!="Metal"||
        (item[2]!="pose"&&item[2]!="geometry")||reference.Value<bool>("geometry")!=(item[2]=="geometry"))
        throw new Exception("Missing or stale player recording for "+item[0]);
}
var catalog=string.Join("\n",game.Select((item,i)=>item[0]+"|"+before[i]));
string preparedSha256;
using(var hash=SHA256.Create())
    preparedSha256=BitConverter.ToString(hash.ComputeHash(System.Text.Encoding.ASCII.GetBytes(catalog))).Replace("-","").ToLowerInvariant();
using(var prepared=LensBuild.PreparePlayer(paths))
{
    current=SceneManager.GetActiveScene();
    var entries=File.ReadAllLines("Inputs/package-projects.txt");
    var rows=new List<object>();
    foreach(var key in entries.Where(x=>x.Length>0))
    {
        var parts=key.Split('|');
        if(parts.Length!=3||parts[0].Length>32||!parts[0].All(x=>x>='a'&&x<='z'||x>='0'&&x<='9'))throw new Exception("Invalid fixture.");
        var id=parts[0];
        if(parts[2]!="player"||!game.Any(e=>e[0]==id&&e[1]==parts[1]))throw new Exception("Select a scene from the prepared player.");
        const string stamp="render";
        var file=files.Single(p=>Path.GetFileNameWithoutExtension(p)==parts[1]);
        var expected=Fingerprint(file);
        if(AssetDatabase.GetDependencies(file).Any(p=>AssetDatabase.GetMainAssetTypeAtPath(p)==typeof(AudioClip)))
            throw new Exception("The player validation scene must be silent.");
        if(current.isDirty&&emptyRig&&current.rootCount==0)current=EditorSceneManager.OpenScene(current.path);
        var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        try
        {
            var options=new PolySpecs.Editor.BuildOptions {apiUsageFrame=-1,packageId="dev.polyspecs.tests."+stamp+id,includeAudio=false,preparedPlayer=prepared};
            string folder=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
            {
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
                if((string)reference["boundary"]!="PostLateUpdate"||(string)reference["runner"]!="Player"||(int)reference["endFrames"]<60)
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
            var report=LensBuild.Build(folder,options);
            if(!report.playerPrepared||report.preparedSceneCount!=paths.Length)throw new Exception("Unexpected preparation size.");
            File.WriteAllText(Path.Combine(directory,id+".json"),report.ToJson());
            var issues=report.issues.Where(i=>i.severity=="error").ToArray();
            var row=new {id,scene=parts[1],source=expected,report.objects,report.methods,errors=issues.Length,
                warnings=report.issues.Count-issues.Length,report.playerPrepared,report.preparedSceneCount,preparedSha256,report.packageBytes,report.accepted,report.signatureVerified};
            File.WriteAllText(Path.Combine(directory,id+".summary"),JsonConvert.SerializeObject(row));
            if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-"+stamp+id+".txt",folder);
            rows.Add(new{id,report.objects,report.methods,errors=issues.Length,report.accepted,report.playerPrepared,first=issues.FirstOrDefault()?.message});
        }
        finally
        {
            SceneManager.SetActiveScene(current);EditorSceneManager.CloseScene(scene,true);
            if(Fingerprint(file)!=expected)throw new Exception("Source scene changed during analysis.");
        }
    }
    if(!paths.Select(Fingerprint).SequenceEqual(before))
        throw new Exception("Scene changed during the prepared exports.");
    return rows;
}
