using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

// Independent frame pacing run in the same installed game. The observer
// collects intervals only. No pose player or compiler usage instrumentation.
var stage=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||
   stage.path!="Assets/Compatibility/Stage.unity"||stage.rootCount!=0||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")
    throw new Exception("Use the empty compatibility lab.");
if(stage.isDirty)stage=EditorSceneManager.OpenScene(stage.path);
string Fingerprint(string path){
    using var hash=SHA256.Create();
    using var input=File.OpenRead(path);
    return BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant();
}
var candidates=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath).ToArray();
var game=File.ReadAllLines("Inputs/project-reference.txt").Where(x=>x.Length>0).Select(x=>x.Split('|')).ToArray();
var paths=game.Select(e=>candidates.Single(p=>Path.GetFileNameWithoutExtension(p)==e[1])).ToArray();
var expected=paths.Select(Fingerprint).ToArray();
for(int i=0;i<game.Length;i++){
    var key=game[i][0];
    if(!System.Text.RegularExpressions.Regex.IsMatch(key,"^[a-z0-9]{1,32}$"))throw new Exception("Invalid ID.");
    var info=JObject.Parse(File.ReadAllText("Builds/PlayerAudit/"+key+".play"));
    if((string)info["source"]!=expected[i]||(string)info["runner"]!="Player"||
       (string)info["unity"]!=Application.unityVersion||(string)info["graphics"]!="Metal")
        throw new Exception("The scene or reference changed.");
}
var catalog=string.Join("\n",game.Select((item,i)=>item[0]+"|"+expected[i]));
string preparedSha256;
using(var hash=SHA256.Create())
    preparedSha256=BitConverter.ToString(hash.ComputeHash(System.Text.Encoding.ASCII.GetBytes(catalog))).Replace("-","").ToLowerInvariant();
var samples=File.ReadAllLines("Inputs/library-timing.txt").Where(id=>id.Length>0).ToArray();
if(samples.Length<1||samples.Length!=samples.Distinct().Count()||!samples.All(id=>game.Count(x=>x[0]==id)==1))
    throw new Exception("Select original scenes from the game.");
var observations=Path.GetFullPath("Inputs/LibraryPace.js");
var output=new List<object>();
using(var player=LensBuild.PreparePlayer(paths)){
    foreach(var id in samples){
        int index=Array.FindIndex(game,x=>x[0]==id);
        var path=paths[index];
        if(stage.isDirty&&stage.rootCount==0)stage=EditorSceneManager.OpenScene(stage.path);
        var scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
        try{
            SceneManager.SetActiveScene(scene);
            var folder=Path.GetFullPath("Builds/Pacing-"+Guid.NewGuid().ToString("N"));
            var r=LensBuild.Build(folder,new PolySpecs.Editor.BuildOptions{
                packageId="dev.polyspecs.tests.pace"+id,preparedPlayer=player,
                recordFrameIntervals=true,extension=observations
            });
            if(!r.accepted||!r.signatureVerified||!r.playerPrepared||r.preparedSceneCount!=paths.Length||
               r.packageBytes>PolySpecs.Editor.BuildOptions.MaximumBytes)
                throw new InvalidDataException("Check pacing build "+id+" "+string.Join(",",r.issues.Where(i=>i.severity=="error").Select(i=>i.code)));
            var summary=new {id,source=expected[index],preparedSha256,r.preparedSceneCount,r.packageBytes,r.sha256,
                trace=Fingerprint(observations),r.objects,r.methods};
            File.WriteAllText(Path.Combine(folder,"timing.json"),JsonConvert.SerializeObject(summary));
            File.WriteAllText("Builds/latest-pace"+id+".txt",folder);
            output.Add(summary);
        }finally{
            SceneManager.SetActiveScene(stage);
            EditorSceneManager.CloseScene(scene,true);
        }
    }
}
if(!paths.Select(Fingerprint).SequenceEqual(expected))throw new Exception("Original scene bytes changed.");
return output;
