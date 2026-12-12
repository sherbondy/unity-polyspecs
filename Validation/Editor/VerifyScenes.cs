// Run through Unity Pipeline script eval in an isolated SampleLab project.
// Only imports data-only scenes identified by tools/survey.py. All other
// referenced projects stay outside Assets, including all scripts and plugins.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
var root=Path.GetFullPath("../..");
if(!File.Exists(root+"/Validation/scenes.json")||!Application.dataPath.EndsWith("/SampleLab/Assets"))
    throw new InvalidOperationException("Use an isolated SampleLab project in .work.");
var manifest=JArray.Parse(File.ReadAllText(root+"/Validation/scenes.json"));
var entries=manifest.OfType<JObject>().Where(r=>(int)r["scripts"]==0&&(int)r["prefabs"]==0).ToArray();
var source=Path.GetFullPath("../upstream")+"/";
var properties=File.Exists("Inputs/materials.json")?JObject.Parse(File.ReadAllText("Inputs/materials.json")):new JObject();
var prev=SceneManager.GetActiveScene();
var folder="Assets/PolySpecs Scene Checks";
if(!AssetDatabase.IsValidFolder(folder))AssetDatabase.CreateFolder("Assets",Path.GetFileName(folder));
var allowed=new HashSet<int>{1,4,20,23,29,33,54,64,65,81,104,108,135,136,157,196,1660057539};
var output=Path.GetFullPath("Builds/Raw-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(output);
File.WriteAllText("Builds/current-raw.txt",output);
var results=new JArray();
foreach(var row in entries)
{
    var id=(string)row["sha256"];
    var record=new JObject{{"sha256",id},{"path",(string)row["path"]},{"project",(string)row["project"]}};
    results.Add(record);
    Scene scene=default;
    var created=new Dictionary<string,Material>();
    try
    {
        string path=Path.GetFullPath(source+((string)row["project"]).Replace("/","--")+"/"+(string)row["path"]);
        if(!path.StartsWith(source,StringComparison.Ordinal)||!path.EndsWith(".unity",StringComparison.Ordinal))throw new Exception("Invalid source path");
        var bytes=File.ReadAllBytes(path);
        using var hash=SHA256.Create();
        if(BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","").ToLowerInvariant()!=id)throw new Exception("Source changed");
        var text=System.Text.Encoding.UTF8.GetString(bytes);
        if(!text.StartsWith("%YAML")||text.Contains("m_Script:")||text.Contains("m_SourcePrefab:")||
            Regex.Matches(text,@"^--- !u!(\d+)",RegexOptions.Multiline).Cast<Match>().Any(m=>!allowed.Contains(int.Parse(m.Groups[1].Value))))
            throw new Exception("Unexpected scene class");
        var label=results.Count.ToString("00")+"_"+id.Substring(0,12);
        record["fixture"]=label;
        var import=folder+"/"+label+".unity";
        if(!File.Exists(import))
        {
            File.Copy(path,import);
            AssetDatabase.ImportAsset(import,ImportAssetOptions.ForceSynchronousImport);
        }
        if(!File.ReadAllBytes(import).SequenceEqual(bytes))throw new Exception("Unexpected import contents");
        // No resave, scene repair, tag edits, scene scripts, or prefab expansion.
        scene=EditorSceneManager.OpenScene(import,OpenSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        var objects=scene.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<Transform>(true)).ToArray();
        var renderers=objects.Select(t=>t.GetComponent<MeshRenderer>()).Where(r=>r).ToArray();
        record["unityObjects"]=objects.Length;
        record["renderers"]=renderers.Length;
        record["missingOnImport"]=renderers.Sum(r=>r.sharedMaterials.Count(m=>!m));
        // Optional scalar comparison for external material slots. Reconstruct
        // numeric test colors in memory. The source scene remains untouched.
        int replacements=0;
        if(properties[(string)row["project"]+"/"+(string)row["path"]] is JObject overrides)
        {
            foreach(var mesh in renderers)
            {
                var idInScene=GlobalObjectId.GetGlobalObjectIdSlow(mesh).targetObjectId.ToString();
                if(mesh.sharedMaterial||!(overrides[idInScene] is JObject props))continue;
                var cache=props.ToString(Formatting.None);
                if(!created.TryGetValue(cache,out var mat))
                {
                    mat=new Material(Shader.Find("Universal Render Pipeline/Lit"));
                    var c=props["color"];
                    mat.color=new Color((float)c[0],(float)c[1],(float)c[2],(float)c[3]);
                    mat.SetFloat("_Metallic",(float)props["metallic"]);
                    mat.SetFloat("_Smoothness",(float)props["smoothness"]);
                    if((bool)props["transparent"])mat.SetFloat("_Surface",1);
                    created.Add(cache,mat);
                }
                mesh.sharedMaterial=mat;replacements++;
            }
        }
        record["numericReplacements"]=replacements;
        record["missingMaterialSlots"]=renderers.Sum(r=>r.sharedMaterials.Count(m=>!m));
        record["rigidbodies"]=objects.Count(t=>t.GetComponent<Rigidbody>());
        record["colliders"]=objects.Sum(t=>t.GetComponents<Collider>().Length);
        var dir=Path.Combine(output,label);
        var report=LensBuild.Build(dir,new BuildOptions{packageId="dev.polyspecs.check.s"+label.Replace("_","")},true);
        record["accepted"]=report.accepted;
        record["objectCount"]=report.objects;
        record["methods"]=report.methods;
        record["triangles"]=report.triangles;
        record["warnings"]=JArray.FromObject(report.issues.Select(i=>i.code).Distinct());
        record["bytes"]=report.packageBytes;
        if(report.accepted)
        {
            var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
            var nodes=(JArray)doc["nodes"];
            record["meshNodes"]=nodes.Count(n=>n["parts"] is JArray p&&p.Count>0);
            record["exportedColliders"]=nodes.Sum(n=>n["shapes"] is JArray s?s.Count:0);
            record["exportedBodies"]=nodes.Count(n=>n["body"]!=null);
        }
        else record["error"]=string.Join(", ",report.issues.Where(i=>i.severity=="error").Take(3).Select(i=>i.code));
    }
    catch(Exception ex){record["error"]=ex.GetType().Name+": "+ex.Message;record["accepted"]=false;}
    finally
    {
        if(prev.IsValid())SceneManager.SetActiveScene(prev);
        if(scene.IsValid()&&scene.isLoaded)EditorSceneManager.CloseScene(scene,true);
        foreach(var mat in created.Values)UnityEngine.Object.DestroyImmediate(mat);
        File.WriteAllText(Path.Combine(output,"checks.json"),results.ToString(Formatting.Indented));
    }
}
return new {output, count=results.Count, accepted=results.Count(r=>(bool?)r["accepted"]==true)};
