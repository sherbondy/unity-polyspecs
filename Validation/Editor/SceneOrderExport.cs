// Geometry only. Export the saved fixtures with the default compiler,
// before reading any reference poses or Unity player tables.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs.Editor;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

var lab=Path.GetDirectoryName(Application.dataPath).Replace('\\','/');
var previous=SceneManager.GetActiveScene();
if(!lab.EndsWith("/.work/Unity67/Mechanisms")||
    !Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||previous.isDirty||
    Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Any(p=>p!="Assets/WorldTests/WorldChecks.cs")||
    File.ReadAllText("AgentScripts/source-pin.txt")!=(string)JObject.Parse(
        File.ReadAllText("../../../Validation/projects.lock.json"))["Unity-Technologies/PhysicsExamples2D"])
    throw new InvalidOperationException("Use the pinned geometry project with only the optional WorldTests assembly.");
var trials=File.ReadAllText("Builds/latest-trials.txt").Trim();
if(Path.GetDirectoryName(trials)!=lab+"/Builds"||!Path.GetFileName(trials).StartsWith("Trials-"))
    throw new IOException("Select the pinned geometry inventory.");
var names=JArray.Parse(File.ReadAllText(trials+"/trials.json")).Where(r=>(string)r["status"]=="compared")
    .Select(r=>(string)r["name"]).OrderBy(n=>n,StringComparer.Ordinal).ToArray();
var lookup=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .ToDictionary(p=>Path.GetFileNameWithoutExtension(p),p=>p,StringComparer.Ordinal);
if(names.Length!=54||names.Distinct().Count()!=54||lookup.Count!=94||names.Except(lookup.Keys).Any())
    throw new InvalidDataException("The comparison requires all 54 dynamic scenes.");

GameObject[] PhysicalObjects(Scene scene)
{
    var roots=scene.GetRootGameObjects();
    var all=roots.SelectMany(r=>r.GetComponentsInChildren<Transform>(true)).Select(t=>t.gameObject).ToArray();
    // As in MechanismTrials, the private project contains no presentation
    // dependencies. Preserve names, hierarchy and all physical components.
    foreach(var go in all){
        GameObjectUtility.RemoveMonoBehavioursWithMissingScript(go);
        foreach(var c in go.GetComponents<Component>().Reverse())
            if(c is Renderer||c is TextMesh||c is Animator||c is Animation||c is ParticleSystem||
               c is MonoBehaviour||c is AudioSource)
                UnityEngine.Object.DestroyImmediate(c);
    }
    return all;
}

var dir=lab+"/Builds/SceneDefaults-"+Guid.NewGuid().ToString("N");
if(Directory.Exists(dir))throw new IOException("Expected an empty export location.");
Directory.CreateDirectory(dir);
var summary=new JArray();
foreach(var name in names){
    var scene=EditorSceneManager.OpenScene(lookup[name],OpenSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(scene);
        var all=PhysicalObjects(scene);
        Physics2D.SyncTransforms();
        var bodies=all.SelectMany(go=>go.GetComponents<Rigidbody2D>()).ToArray();
        var colliders=all.Sum(go=>go.GetComponents<Collider2D>().Length);
        var joints=all.Sum(go=>go.GetComponents<Joint2D>().Length);
        var options=new PolySpecs.Editor.BuildOptions{
            includeAudio=false,native=false,packageId="dev.polyspecs.mechanisms"
        };
        var folder=Path.Combine(dir,name);
        var report=LensBuild.Build(folder,options,false);
        if(report.Failed||report.playerPrepared||report.playerRankedPhysics!=0)throw new InvalidOperationException(name+" "+JsonConvert.SerializeObject(report.issues));
        var doc=JObject.Parse(File.ReadAllText(Path.Combine(folder,"scene.json")));
        var nodes=doc["nodes"].Where(n=>(bool?)n["body"]?["d2"]==true).ToArray();
        if(nodes.Length!=bodies.Length||nodes.Where((n,i)=>(string)n["name"]!=bodies[i].name||
            (int)n["body"]["bodyType"]!=(int)bodies[i].bodyType||
            (bool)n["body"]["simulated"]!=bodies[i].simulated).Any())
            throw new InvalidDataException("Unexpected body identity in "+name);
        summary.Add(new JObject{
            {"name",name},{"bodies",bodies.Length},{"joints",joints},{"colliders",colliders},
            {"ids",new JArray(nodes.Select(n=>(int)n["id"]))},
            {"ranked",report.sceneRankedPhysics},
            {"diagnostics",new JArray(report.issues.Select(i=>i.code).Distinct().OrderBy(c=>c))}
        });
    }finally{
        SceneManager.SetActiveScene(previous);
        EditorSceneManager.CloseScene(scene,true);
    }
}
File.WriteAllText(dir+"/exports.json",summary.ToString(Formatting.None));
File.WriteAllText(lab+"/Builds/latest-defaults.txt",dir);

// Separately sign a complete scene catalog for each backend. Only the
// geometry copies in the newly-created folder are temporary. Preserving
// scene object IDs lets the same reader handle all additional levels.
var id=Guid.NewGuid().ToString("N");
var group=lab+"/Builds/Bodies-"+id;
var asset="Assets/BodyScenes-"+id;
Directory.CreateDirectory(group);
var packs=new JArray();
var paths=names.Select(name=>asset+"/"+name+".unity").ToArray();
if(Directory.Exists(asset)||string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","BodyScenes-"+id)))
    throw new IOException("Create an empty folder inside the private lab.");
try{
    int total=0;
    foreach(var path in paths){
        var scene=EditorSceneManager.OpenScene(lookup[Path.GetFileNameWithoutExtension(path)],OpenSceneMode.Additive);
        try{
            SceneManager.SetActiveScene(scene);
            var all=PhysicalObjects(scene);
            total+=all.Sum(go=>go.GetComponents<Component>().Count(c=>c is Rigidbody2D||c is Joint2D||c is Collider2D));
            if(!EditorSceneManager.SaveScene(scene,path,true))
                throw new IOException("Unable to save geometry copy "+path);
        }finally{
            SceneManager.SetActiveScene(previous);
            EditorSceneManager.CloseScene(scene,true);
        }
    }
    AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
    foreach(bool native in new[]{true,false}){
        var label=native?"bodies-native":"bodies-script";
        var scene=EditorSceneManager.OpenScene(paths[0],OpenSceneMode.Additive);
        try{
            SceneManager.SetActiveScene(scene);
            Physics2D.SyncTransforms();
            var opts=new PolySpecs.Editor.BuildOptions{
                includeAudio=false,native=native,additionalScenes=paths.Skip(1).ToArray(),
                physics2D=native?PolySpecs.Editor.PhysicsBackend2D.Accelerated:PolySpecs.Editor.PhysicsBackend2D.Box2D,
                packageId="dev.polyspecs.tests."+label.Replace("-",""),
                extension=Path.GetFullPath("AgentScripts/BodyTrace.js")
            };
            var folder=Path.Combine(group,label);
            var report=LensBuild.Build(folder,opts);
            if(report.Failed||!report.accepted||!report.signatureVerified||report.playerPrepared||report.playerRankedPhysics!=0)
                throw new InvalidOperationException(label+" "+JsonConvert.SerializeObject(report.issues.Where(r=>r.severity=="error").Select(r=>r.code+" "+r.message).Distinct().Take(6)));
            var doc=JObject.Parse(File.ReadAllText(folder+"/scene.json"));
            if(!doc["scenes"].Select(s=>(string)s["name"]).SequenceEqual(names))
                throw new InvalidDataException("Scene inventory changed.");
            if(report.sceneRankedPhysics!=total)throw new InvalidOperationException(label+" ranked "+report.sceneRankedPhysics+" of "+total+" physics components.");
            packs.Add(new JObject{{"label",label},{"bytes",report.packageBytes},{"ranked",report.sceneRankedPhysics},{"sha256",report.sha256}});
        }finally{
            SceneManager.SetActiveScene(previous);
            EditorSceneManager.CloseScene(scene,true);
        }
    }
}finally{
    if(!AssetDatabase.DeleteAsset(asset))throw new IOException("The private geometry copies need cleanup.");
}
File.WriteAllText(group+"/packs.json",packs.ToString(Formatting.None));
File.WriteAllText(lab+"/Builds/latest-bodies.txt",group);
return new{dir,group,scenes=summary.Count,ranked=summary.Sum(r=>(int)r["ranked"]),packs};
