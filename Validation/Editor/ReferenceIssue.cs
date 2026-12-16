using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

// Verify a missing Unity reference by building the untouched scene alone.
// Keep target, category and fingerprints only. Player logs can contain
// project paths and proprietary component names.
var current=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/CompatLab/Assets")||
   current.isDirty||SceneManager.sceneCount!=1||current.path!="Assets/Compatibility/Stage.unity"||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Use an idle compatibility stage.");
var id=File.ReadAllText("Inputs/verify-scene.txt").Trim();
if(!System.Text.RegularExpressions.Regex.IsMatch(id,"^[a-z0-9]{1,32}$"))throw new ArgumentException("Invalid id");
var summary=JObject.Parse(File.ReadAllText("Builds/PackageAudit/"+id+".summary"));
if((string)summary["id"]!=id||!(bool)summary["signatureVerified"])
    throw new Exception("Verify the standalone Editor scene first.");
var path=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath)
    .Single(s=>Path.GetFileNameWithoutExtension(s)==(string)summary["scene"]);
string Digest(byte[] bytes)=>BitConverter.ToString(SHA256.Create().ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
var source=Digest(File.ReadAllBytes(path));
if(source!=(string)summary["source"]||
   AssetDatabase.GetDependencies(path).Any(p=>AssetDatabase.GetMainAssetTypeAtPath(p)==typeof(AudioClip)))
    throw new Exception("The scene must match the original silent reference.");
var folder=Path.GetFullPath("Builds/ReferenceCheck-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(folder);
var errors=new List<string>();
void Observe(string message,string stack,LogType type){
    if(type==LogType.Error||type==LogType.Exception||type==LogType.Assert)errors.Add(message);
}
try{
    Application.logMessageReceived+=Observe;
    var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        target=BuildTarget.StandaloneOSX,scenes=new[]{path},locationPathName=Path.Combine(folder,"Test.app"),
        options=BuildOptions.StrictMode
    });
    if(Digest(File.ReadAllBytes(path))!=source)throw new Exception("Source changed during build");
    if(report.summary.result==UnityEditor.Build.Reporting.BuildResult.Succeeded)
        return new{available=true,source};
    if(report.summary.result!=UnityEditor.Build.Reporting.BuildResult.Failed||report.summary.totalErrors==0)
        throw new Exception("No complete failed build report.");
    errors.AddRange(report.steps.SelectMany(s=>s.messages).Where(m=>m.type==LogType.Error).Select(m=>m.content));
    if(errors.Count==0)throw new Exception("Missing failure evidence.");
    bool removed=errors.Any(s=>s.Contains(path)&&s.Contains("is no longer available")&&s.Contains("Component "));
    bool gui=removed&&errors.Any(s=>s.Contains(path)&&s.Contains("Component GUI Layer "));
    var result=new {id,source,unity=Application.unityVersion,target=report.summary.platform.ToString(),
        result=report.summary.result.ToString(),errors=report.summary.totalErrors,
        reason=gui?"RemovedGUILayer":removed?"RemovedComponent":"BuildFailure",
        diagnostics=Digest(Encoding.UTF8.GetBytes(string.Join("\n",errors.Distinct().OrderBy(s=>s,StringComparer.Ordinal))))};
    File.WriteAllText("Builds/PlayerAudit/"+id+".unavailable",JsonConvert.SerializeObject(result));
    return result;
}finally{
    Application.logMessageReceived-=Observe;
    if(Directory.Exists(folder))Directory.Delete(folder,true);
}
