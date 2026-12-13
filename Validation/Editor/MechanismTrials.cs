// Run only via Unity Pipeline in the private, data-only project staged by
// tools/mechanisms.py. No changes to the imported scenes are saved.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs.Editor;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
var pin=File.ReadAllText("AgentScripts/source-pin.txt");
if(!Application.dataPath.EndsWith("/.work/Mechanisms/Assets")||
   pin!=(string)JObject.Parse(File.ReadAllText("../../Validation/projects.lock.json"))["Unity-Technologies/PhysicsExamples2D"]||
   Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Any())
    throw new Exception("Use tools/mechanisms.py in a private project without external scripts.");
var prev=SceneManager.GetActiveScene();
var dir=Path.GetFullPath("Builds/Trials-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var summary=new JArray();
var selection=File.Exists("AgentScripts/section.txt")?File.ReadAllText("AgentScripts/section.txt").Trim():"";
var files=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .Where(p=>p.Contains(selection)).OrderBy(p=>p,StringComparer.Ordinal).ToArray();
foreach(string path in files)
{
    var label=Path.GetFileNameWithoutExtension(path);
    var row=new JObject{{"name",label},{"group",path.Split('/')[3]}};
    summary.Add(row);
    Scene scene=default,preview=default,original=default;
    try{
        scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        var roots=scene.GetRootGameObjects();
        foreach(var go in roots)if(PrefabUtility.IsOutermostPrefabInstanceRoot(go))
            PrefabUtility.UnpackPrefabInstance(go,PrefabUnpackMode.Completely,InteractionMode.AutomatedAction);
        var all=roots.SelectMany(root=>root.GetComponentsInChildren<Transform>(true)).Select(t=>t.gameObject).ToArray();
        row["missing"]=all.Sum(go=>GameObjectUtility.RemoveMonoBehavioursWithMissingScript(go));
        // Limit the comparison to physical behaviour. Drop presentation,
        // labels and animator components whose assets were not imported.
        foreach(var go in all)
        {
            foreach(var c in go.GetComponents<Component>().Reverse())
                if(c is Renderer||c is TextMesh||c is Animator||c is Animation||c is ParticleSystem||
                   c is MonoBehaviour||c is AudioSource)
                    UnityEngine.Object.DestroyImmediate(c);
        }
        var bodies=all.Select(go=>go.GetComponent<Rigidbody2D>()).Where(b=>b).ToArray();
        var joints=all.SelectMany(go=>go.GetComponents<Joint2D>()).ToArray();
        row["bodies"]=bodies.Length;
        row["dynamic"]=bodies.Count(b=>b.simulated&&b.bodyType==RigidbodyType2D.Dynamic&&b.gameObject.activeInHierarchy);
        row["joints"]=joints.Length;
        row["effectors"]=all.Sum(go=>go.GetComponents<Effector2D>().Length);
        row["colliders"]=all.Sum(go=>go.GetComponents<Collider2D>().Length);
        if((int)row["dynamic"]==0){row["status"]="no-dynamic";continue;}
        var names=bodies.Select(b=>b.name).ToArray();
        for(int i=0;i<bodies.Length;i++)bodies[i].name="Body "+i;
        Physics2D.SyncTransforms();
        var opts=new PolySpecs.Editor.BuildOptions{includeAudio=false,native=false,packageId="dev.polyspecs.mechanisms"};
        string folder=Path.Combine(dir,label);
        var report=LensBuild.Build(folder,opts,false);
        row["diagnostics"]=new JArray(report.issues.Select(item=>item.code).Distinct().OrderBy(id=>id));
        if(report.Failed){row["status"]="export";continue;}
        void Record(Scene world,Rigidbody2D[] targets,string file){
            var physics=world.GetPhysicsScene2D();
            if(!physics.IsValid()||physics==Physics2D.defaultPhysicsScene)throw new Exception("Use a separate physics world.");
            var rows=new List<float[][]>();
            for(int frame=0;frame<=100;frame++){
                if(frame>0&&!physics.Simulate(.02f))throw new Exception("Could not step simulation");
                if(frame==0||frame==1||frame%10==0)
                    rows.Add(targets.Select(b=>new[]{b.position.x,b.position.y,b.rotation}).ToArray());
            }
            File.WriteAllText(Path.Combine(folder,file),JsonConvert.SerializeObject(rows));
        }
        // Open the original roots directly in their own physics world.
        // Moving them into another scene can change creation order and
        // disconnect legacy composite sources on deserialization.
        const int repeats=5;
        row["repeats"]=repeats;
        for(int run=0;run<repeats;run++){
            original=EditorSceneManager.OpenPreviewScene(path);
            var loaded=original.GetRootGameObjects().SelectMany(root=>root.GetComponentsInChildren<Rigidbody2D>(true)).ToArray();
            if(loaded.Length!=bodies.Length||loaded.Where((b,i)=>
                b.name!=names[i]||b.bodyType!=bodies[i].bodyType||b.simulated!=bodies[i].simulated||
                b.gameObject.activeInHierarchy!=bodies[i].gameObject.activeInHierarchy||
                Vector2.Distance(b.position,bodies[i].position)>.0001f||
                Mathf.Abs(Mathf.DeltaAngle(b.rotation,bodies[i].rotation))>.001f).Any())
                throw new Exception("Source and export no longer agree on body order or initial pose.");
            Record(original,loaded,run==0?"reference.json":$"reference-{run}.json");
            EditorSceneManager.ClosePreviewScene(original);
            original=default;
        }
        // Retain the original 0.8 measurement procedure as a control.
        preview=EditorSceneManager.NewPreviewScene();
        var group=new GameObject("Bench");
        foreach(var root in roots)root.transform.SetParent(group.transform,false);
        SceneManager.MoveGameObjectToScene(group,preview);
        Record(preview,bodies,"reparented.json");
        row["status"]="compared";
    }
    catch(Exception ex){row["status"]="capture";row["error"]=ex.Message;}
    finally{
        SceneManager.SetActiveScene(prev);
        if(original.IsValid())EditorSceneManager.ClosePreviewScene(original);
        if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
        if(scene.IsValid())EditorSceneManager.CloseScene(scene,true);
    }
}
File.WriteAllText(dir+"/trials.json",summary.ToString(Formatting.None));
File.WriteAllText("Builds/latest-trials.txt",dir);
return new{dir,count=files.Length,results=summary.GroupBy(row=>(string)row["status"]).Select(g=>new{g.Key,scenes=g.Count()})};
