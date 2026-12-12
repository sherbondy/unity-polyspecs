// The input file is numeric-only: no Unity scripts, prefabs, game assets or
// vendor project settings. Rebuild individual component graphs in SampleLab.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Object=UnityEngine.Object;
if(!Application.dataPath.EndsWith("/SampleLab/Assets"))throw new Exception("Use a separate SampleLab project.");
var input=JArray.Parse(File.ReadAllText("Inputs/fixtures.json"));
var task=File.Exists("Inputs/task.json")?JObject.Parse(File.ReadAllText("Inputs/task.json")):new JObject();
int start=(int?)task["from"]??0;
int take=(int?)task["take"]??input.Count;
bool package=(bool?)task["package"]??false;
var stamp=(string)task["run"]??Guid.NewGuid().ToString("N");
if(!System.Text.RegularExpressions.Regex.IsMatch(stamp,"^[a-zA-Z0-9-]+$"))throw new Exception("Invalid run name.");
var output=Path.GetFullPath("Builds/Matrix-"+stamp);
Directory.CreateDirectory(output);
File.WriteAllText("Builds/current-matrix.txt",output);
var before=SceneManager.GetActiveScene();
var material=new Material(Shader.Find("Universal Render Pipeline/Lit")){color=new Color(.2f,.85f,.68f)};
var primitives=new Dictionary<string,Mesh>();
Vector3 V(JToken a)=>new Vector3((float)a[0],(float)a[1],a.Count()>2?(float)a[2]:0);
Quaternion Q(JToken a)=>new Quaternion((float)a[0],(float)a[1],(float)a[2],(float)a[3]);
int passed=0,failed=0;
try
{
    foreach(var fixture in input.Skip(start).Take(take))
    {
        var id=(string)fixture["id"];
        if(!System.Text.RegularExpressions.Regex.IsMatch(id,"^[0-9]+$"))throw new Exception("Invalid fixture number");
        var dir=output+"/"+id;
        if(File.Exists(dir+".json"))continue;
        var result=new JObject{{"id",id},{"sha256",(string)fixture["sha256"]},{"project",(string)fixture["project"]},
            {"path",(string)fixture["path"]},{"attemptPackage",package}};
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        try
        {
            if(primitives.Count==0)
                foreach(PrimitiveType kind in Enum.GetValues(typeof(PrimitiveType)))
                {
                    var go=GameObject.CreatePrimitive(kind);
                    primitives.Add(kind.ToString(),go.GetComponent<MeshFilter>().sharedMesh);
                    Object.DestroyImmediate(go);
                }
            var list=new List<GameObject>();
            int meshes=0,bodies=0,colliders=0;
            foreach(var item in fixture["nodes"])
            {
                int parent=(int)item["parent"];
                var go=new GameObject("Probe "+list.Count);
                go.SetActive(false);
                if(parent>=0)go.transform.SetParent(list[parent].transform,false);
                go.transform.SetLocalPositionAndRotation(V(item["p"]),Q(item["q"]));
                go.transform.localScale=V(item["s"]);
                go.layer=Mathf.Clamp((int?)item["layer"]??0,0,31);
                list.Add(go);
                if(item["mesh"]!=null)
                {
                    go.AddComponent<MeshFilter>().sharedMesh=primitives[(string)item["mesh"]];
                    go.AddComponent<MeshRenderer>().sharedMaterial=material;
                    meshes++;
                }
                if(item["meshBounds"]!=null)
                {
                    go.AddComponent<MeshCollider>().sharedMesh=primitives[(string)item["meshBounds"]];
                    colliders++;
                }
                if(item["shapes"] is JArray shapes)
                foreach(var shape in shapes)
                {
                    Vector3 center=V(shape["center"]),size=V(shape["size"]);
                    float radius=(float)shape["radius"];
                    Collider c=null;
                    Collider2D c2=null;
                    switch((int)shape["kind"])
                    {
                        case 65:var box=go.AddComponent<BoxCollider>();box.center=center;box.size=size;c=box;break;
                        case 135:var ball=go.AddComponent<SphereCollider>();ball.center=center;ball.radius=radius;c=ball;break;
                        case 136:
                            var cap=go.AddComponent<CapsuleCollider>();cap.direction=(int)shape["direction"];cap.center=center;
                            cap.radius=radius;cap.height=(float)shape["height"];c=cap;break;
                        case 61:var rect=go.AddComponent<BoxCollider2D>();rect.size=size;c2=rect;break;
                        case 58:var circle=go.AddComponent<CircleCollider2D>();circle.radius=radius;c2=circle;break;
                        case 70:
                            var capsule=go.AddComponent<CapsuleCollider2D>();
                            capsule.direction=(CapsuleDirection2D)(int)shape["direction"];capsule.size=size;c2=capsule;break;
                        default:throw new ArgumentException("Unsupported test collider");
                    }
                    if(c){c.isTrigger=(bool)shape["trigger"];c.enabled=(bool)shape["enabled"];}
                    if(c2){c2.offset=center;c2.isTrigger=(bool)shape["trigger"];c2.enabled=(bool)shape["enabled"];}
                    colliders++;
                }
                if(item["body"] is JObject body)
                {
                    if((int)body["kind"]==54)
                    {
                        var b=go.AddComponent<Rigidbody>();
                        b.mass=Mathf.Max(.0001f,(float)body["mass"]);b.isKinematic=(bool)body["kinematic"];
                        b.constraints=(RigidbodyConstraints)(int)body["constraints"];b.useGravity=(float)body["gravity"]!=0;
                    }
                    else
                    {
                        var b=go.AddComponent<Rigidbody2D>();
                        b.mass=Mathf.Max(.0001f,(float)body["mass"]);b.bodyType=(bool)body["kinematic"]?RigidbodyType2D.Kinematic:RigidbodyType2D.Dynamic;
                        b.constraints=(RigidbodyConstraints2D)(int)body["constraints"];b.gravityScale=(float)body["gravity"];
                    }
                    bodies++;
                }
                go.SetActive((bool?)item["active"]??true);
            }
            result["objects"]=list.Count;result["meshNodes"]=meshes;
            result["bodies"]=bodies;result["colliders"]=colliders;
            var report=LensBuild.Build(dir,new BuildOptions{packageId="dev.polyspecs.probe.n"+id},package);
            result["packageAccepted"]=report.accepted;result["bytes"]=report.packageBytes;
            result["signatureVerified"]=report.signatureVerified;
            result["codes"]=JArray.FromObject(report.issues.Select(i=>i.code).Distinct().OrderBy(c=>c));
            if(report.Failed||package&&!report.accepted)throw new Exception("Export failed");
            var nodes=(JArray)JObject.Parse(File.ReadAllText(dir+"/scene.json"))["nodes"];
            if(list.Count!=nodes.Count||meshes!=nodes.Count(n=>n["parts"] is JArray p&&p.Count>0)||
                bodies!=nodes.Count(n=>n["body"]!=null)||colliders!=nodes.Sum(n=>n["shapes"] is JArray s?s.Count:0))
                throw new Exception("Component count mismatch");
            var index=nodes.ToDictionary(n=>(string)n["name"]);
            for(int i=0;i<list.Count;i++)
            {
                var go=list[i];
                var n=index[go.name];
                int parent=(int)fixture["nodes"][i]["parent"];
                if((int)n["parent"]!=(parent<0?0:(int)index["Probe "+parent]["id"])||
                   (bool)n["active"]!=go.activeSelf||(int)n["layer"]!=go.layer||
                   V(n["p"])!=go.transform.localPosition||V(n["s"])!=go.transform.localScale||
                   Mathf.Abs(Quaternion.Dot(Q(n["q"]),go.transform.localRotation))<.9999f)
                    throw new Exception("Hierarchy or local pose mismatch at node "+i);
            }
            result["structure"]=true;
            passed++;
        }
        catch(Exception ex)
        {
            result["structure"]=false;
            result["error"]=ex.GetType().Name+": "+ex.Message;
            failed++;
        }
        finally
        {
            SceneManager.SetActiveScene(before);
            EditorSceneManager.CloseScene(scene,true);
            File.WriteAllText(dir+".json",result.ToString(Formatting.None));
        }
    }
}
finally{Object.DestroyImmediate(material);}
return new {output, passed,failed};
