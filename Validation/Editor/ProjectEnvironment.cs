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
using UnityEngine.Rendering;

// Run in a private lab after configuring the render pipeline, on the same
// imported assets and settings used to build both Unity references.
var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||
   original.path!="Assets/Compatibility/Stage.unity"||original.rootCount!=0||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use a clean batch test project.");
var asset=GraphicsSettings.currentRenderPipeline;
if(!asset||asset!=GraphicsSettings.defaultRenderPipeline||QualitySettings.renderPipeline!=asset)
    throw new Exception("Set the same pipeline on Graphics and the active quality level.");
var pipeline=UnityEditor.PackageManager.PackageInfo.FindForAssembly(asset.GetType().Assembly);
if(pipeline==null)throw new Exception("No installed pipeline package.");
var scenes=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath).ToArray();
string Hash(string path){
    using(var sha=SHA256.Create())
        return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
}
var reports=new List<object>();
var ids=new HashSet<string>();
foreach(var line in File.ReadAllLines("Inputs/package-projects.txt").Where(v=>v.Length>0)){
    var parts=line.Split('|');
    string id=parts[0];
    if(parts.Length<2||id.Length==0||id.Length>32||!id.All(x=>x>='a'&&x<='z'||x>='0'&&x<='9')||!ids.Add(id))throw new Exception("Invalid scene id.");
    var file=scenes.Single(s=>Path.GetFileNameWithoutExtension(s)==parts[1]);
    var source=Hash(file);
    var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
    try{
        if(!scene.isLoaded||GraphicsSettings.currentRenderPipeline!=asset)throw new Exception("Unexpected render pipeline.");
        var components=scene.GetRootGameObjects().SelectMany(go=>go.GetComponentsInChildren<Component>(true)).ToArray();
        var missing=components.Count(c=>c==null);
        var bound=components.Count(c=>c!=null&&c.GetType().Assembly==asset.GetType().Assembly);
        if(missing!=0)throw new Exception("Resolve missing components before recording a pipeline.");
        reports.Add(new{id,source,components=components.Length,missing,pipelineComponents=bound});
    }finally{EditorSceneManager.CloseScene(scene,true);}
    if(source!=Hash(file))throw new Exception("The original scene changed.");
}
if(reports.Count==0)throw new Exception("No scene selection.");
var result=new{unity=Application.unityVersion,package=pipeline.name,version=pipeline.version,asset=asset.GetType().FullName,scenes=reports};
Directory.CreateDirectory("Builds");
File.WriteAllText("Builds/project-environment.json",JsonConvert.SerializeObject(result));
return result;
