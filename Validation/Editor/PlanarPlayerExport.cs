// Unity Pipeline, batch only. Exercise the production player order reader
// using the same desktop build that supplied the reference poses. Do not
// feed the IDs or positions recorded by PlanarPlayerCapture to the exporter.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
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
    Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Length!=0||
    File.ReadAllText("AgentScripts/source-pin.txt")!=(string)JObject.Parse(
        File.ReadAllText("../../../Validation/projects.lock.json"))["Unity-Technologies/PhysicsExamples2D"])
    throw new InvalidOperationException("Use the pinned geometry project after removing the capture component.");
var home=File.ReadAllText("Builds/selected-order.txt").Trim();
if(!home.StartsWith(lab+"/Builds/PlayerOrder-",StringComparison.Ordinal)||
    !Guid.TryParseExact(home.Substring((lab+"/Builds/PlayerOrder-").Length),"N",out _)||
    !Directory.Exists(home+"/Order.app"))throw new IOException("Select a private player reference.");
var input=JObject.Parse(File.ReadAllText(home+"/inputs.json"));
if((string)input["unity"]!=Application.unityVersion||
    (string)input["src"]!=File.ReadAllText("Builds/latest-trials.txt").Trim())
    throw new InvalidDataException("Use the same Editor and source as the player.");
var names=input["names"].ToObject<string[]>();
var lookup=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .ToDictionary(p=>Path.GetFileNameWithoutExtension(p),p=>p,StringComparer.Ordinal);
if(names.Length!=54||names.Distinct().Count()!=54||lookup.Count!=94||names.Except(lookup.Keys).Any())
    throw new InvalidDataException("The comparison requires all 54 dynamic scenes.");
var id=Path.GetFileName(home).Substring("PlayerOrder-".Length);
var paths=new[]{"Assets/Comparison-"+id+".unity"}.Concat(names.Select(n=>lookup[n])).ToArray();
// Keep the test hook out of the public SDK. Build normally creates a fresh
// temporary desktop player and deletes it after compilation. Here each export
// reads the retained player, with no build callbacks or texture overrides.
const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
var prepared=typeof(PolySpecs.Editor.BuildOptions).GetField("preparedAssets",flags);
var ctor=prepared.FieldType.GetConstructor(flags,null,new[]{typeof(string[])},null);
var field=prepared.FieldType.GetField("Order",flags);
var read=field.FieldType.GetMethod("Read",flags);
var dir=home+"/Exports-"+Guid.NewGuid().ToString("N");
if(Directory.Exists(dir))throw new IOException("Expected an empty export location.");
Directory.CreateDirectory(dir);
var summary=new JArray();
foreach(var name in names){
    var scene=EditorSceneManager.OpenScene(lookup[name],OpenSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(scene);
        var roots=scene.GetRootGameObjects();
        foreach(var root in roots)if(PrefabUtility.IsOutermostPrefabInstanceRoot(root))
            PrefabUtility.UnpackPrefabInstance(root,PrefabUnpackMode.Completely,InteractionMode.AutomatedAction);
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
        Physics2D.SyncTransforms();
        var bodies=all.SelectMany(go=>go.GetComponents<Rigidbody2D>()).ToArray();
        var colliders=all.Sum(go=>go.GetComponents<Collider2D>().Length);
        var joints=all.Sum(go=>go.GetComponents<Joint2D>().Length);
        var options=new PolySpecs.Editor.BuildOptions{
            includeAudio=false,native=false,packageId="dev.polyspecs.mechanisms"
        };
        var state=ctor.Invoke(new object[]{paths});
        var inspected=new PolySpecs.Editor.BuildReport();
        read.Invoke(field.GetValue(state),new object[]{home+"/Order.app",paths,inspected});
        if(inspected.issues.Any())throw new InvalidOperationException("Unverified player tables in "+name);
        prepared.SetValue(options,state);
        var folder=Path.Combine(dir,name);
        var report=LensBuild.Build(folder,options,false);
        if(report.Failed)throw new InvalidOperationException(name+" "+JsonConvert.SerializeObject(report.issues));
        var doc=JObject.Parse(File.ReadAllText(Path.Combine(folder,"scene.json")));
        var nodes=doc["nodes"].Where(n=>(bool?)n["body"]?["d2"]==true).ToArray();
        if(nodes.Length!=bodies.Length||nodes.Where((n,i)=>(string)n["name"]!=bodies[i].name||
            (int)n["body"]["bodyType"]!=(int)bodies[i].bodyType||
            (bool)n["body"]["simulated"]!=bodies[i].simulated).Any())
            throw new InvalidDataException("Unexpected body identity in "+name);
        summary.Add(new JObject{
            {"name",name},{"bodies",bodies.Length},{"joints",joints},{"colliders",colliders},
            {"ids",new JArray(nodes.Select(n=>(int)n["id"]))},
            {"ranked",report.playerRankedPhysics},
            {"diagnostics",new JArray(report.issues.Select(i=>i.code).Distinct().OrderBy(c=>c))}
        });
    }finally{
        SceneManager.SetActiveScene(previous);
        EditorSceneManager.CloseScene(scene,true);
    }
}
File.WriteAllText(dir+"/exports.json",summary.ToString(Formatting.None));
File.WriteAllText(home+"/latest-exports.txt",dir);
return new{dir,count=summary.Count,ranked=summary.Sum(item=>(int)item["ranked"]),
    unmatched=summary.Where(item=>item["diagnostics"].Any(n=>(string)n=="PS350")).Select(item=>(string)item["name"]).ToArray()};
