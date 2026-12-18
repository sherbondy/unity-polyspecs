// Exercise the original behaviour source and scene references. This project
// contains only the reviewed physics scripts, prefabs, materials and scenes.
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
var validation=lab.EndsWith("/.work/Unity67/Dynamics")?"../../../Validation/":"../../Validation/";
var pin=File.ReadAllText("AgentScripts/source-pin.txt");
if(!Application.isBatchMode||Application.isPlaying||!(lab.EndsWith("/.work/Dynamics")||lab.EndsWith("/.work/Unity67/Dynamics"))||
   pin!=(string)JObject.Parse(File.ReadAllText(validation+"projects.lock.json"))["Unity-Technologies/PhysicsExamples2D"]||
   Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Length!=48)
    throw new Exception("Use tools/mechanisms.py --scripts in a clean project.");
var prev=SceneManager.GetActiveScene();
var wide=File.Exists("AgentScripts/wide.txt")&&File.ReadAllText("AgentScripts/wide.txt").Trim()=="16x9";
var bundles=File.Exists("AgentScripts/bundles.txt")&&File.ReadAllText("AgentScripts/bundles.txt").Trim()=="signed";
var dir=Path.GetFullPath("Builds/"+(bundles?"Simulated-":"Behaviours-")+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var summary=new JArray();
var selection=File.Exists("AgentScripts/section.txt")?File.ReadAllText("AgentScripts/section.txt").Trim():"";
var files=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .Where(p=>p.Contains(selection)).OrderBy(p=>p,StringComparer.Ordinal).ToArray();
foreach(var path in files)
{
    var label=Path.GetFileNameWithoutExtension(path);
    var row=new JObject{{"name",label},{"group",path.Split('/')[3]}};
    summary.Add(row);
    Scene scene=default;
    try{
        scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        var all=scene.GetRootGameObjects().SelectMany(root=>root.GetComponentsInChildren<Transform>(true)).Select(t=>t.gameObject).ToArray();
        row["missing"]=all.Sum(GameObjectUtility.GetMonoBehavioursWithMissingScriptCount);
        var scripts=all.SelectMany(go=>go.GetComponents<MonoBehaviour>()).Where(m=>m).ToList();
        row["scripts"]=new JArray(scripts.Select(m=>m.GetType().Name).Distinct().OrderBy(s=>s));
        row["imgui"]=scripts.Count(m=>m.GetType().GetMethod("OnGUI",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic)!=null);
        Physics2D.SyncTransforms();
        var opts=new PolySpecs.Editor.BuildOptions{includeAudio=false,native=true,
            physics2D=PolySpecs.Editor.PhysicsBackend2D.Accelerated,displayAspect=wide?16f/9f:0,packageId="dev.polyspecs.dynamics"};
        string folder=Path.Combine(dir,label);
        var report=LensBuild.Build(folder,opts,bundles);
        if(bundles&&!report.Failed){row["signed"]=report.signatureVerified;row["bytes"]=report.packageBytes;}
        row["warnings"]=new JArray(report.issues.Where(i=>i.severity=="warning").Select(item=>item.code).Distinct().OrderBy(id=>id));
        row["errors"]=new JArray(report.issues.Where(i=>i.severity=="error").Select(i=>i.code+" "+i.message).Distinct());
        row["methods"]=report.methods;row["objects"]=report.objects;
        row["status"]=report.Failed?"export":"compiled";
    }
    catch(Exception ex){row["status"]="capture";row["error"]=ex.Message;}
    finally{
        SceneManager.SetActiveScene(prev);
        if(scene.IsValid())EditorSceneManager.CloseScene(scene,true);
    }
}
File.WriteAllText(dir+"/trials.json",summary.ToString(Formatting.None));
File.WriteAllText(bundles?"Builds/latest-simulated.txt":"Builds/latest-behaviours.txt",dir);
return new{dir,count=files.Length,results=summary.GroupBy(row=>(string)row["status"]).Select(g=>new{g.Key,scenes=g.Count()})};
