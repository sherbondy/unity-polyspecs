using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using Newtonsoft.Json.Linq;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||VfxBaker.Busy)
    throw new InvalidOperationException("Use a clean local project in Edit Mode after the graph bake.");
var original=SceneManager.GetActiveScene().path;
var entries=EditorBuildSettings.scenes.Where(x=>x.enabled).ToArray();
var start=Path.GetFileNameWithoutExtension(entries[0].path);
if(start!="Init"&&start!="MainMenu")throw new InvalidOperationException("Expected the original sample build order.");
// Explicit opt-in for the original scripts with synthetic contact input.
// Use a project-local extension from Validation/Interop, never sample code.
var trace=File.Exists("Builds/2d-selection.txt")&&File.ReadAllText("Builds/2d-selection.txt").Trim()=="trace";
var root=Path.GetFullPath((trace?"Builds/Trace-":"Builds/Full-")+Guid.NewGuid().ToString("N"));
try{
    if(entries[0].path!=original)EditorSceneManager.OpenScene(entries[0].path,OpenSceneMode.Single);
    var options=new BuildOptions{includeBuildScenes=true,includeAudio=false,textureLimit=2048,
        screenKeys=start=="MainMenu"?"Q E F5 F9":"",
        packageId="dev.polyspecs.trial."+start.ToLowerInvariant()};
    if(trace)options.extension=Path.GetFullPath("AgentScripts/"+(start=="Init"?"GemTrace.js":"FarmTrace.js"));
    var r=LensBuild.Build(root,options);
    // A clean import has no VFX frames yet. Never promote a controls-only
    // export over the last reviewed private preview.
    if(!r.accepted||!r.signatureVerified)
        throw new InvalidDataException("Rejected build. Inspect "+Path.Combine(root,"report.json"));
    var data=JObject.Parse(File.ReadAllText(Path.Combine(root,"scene.json")));
    var clips=((JObject)data["graphs"]).Properties().Select(p=>p.Value["clip"] as JObject).ToArray();
    var textures=(JObject)data["textures"];
    int expected=start=="Init"?23:31;
    bool Available(JToken id)=>id?.Type==JTokenType.String&&textures[(string)id]!=null;
    int baked=clips.Count(c=>c!=null&&Available(c["texture"])&&c["frames"] is JArray frames&&frames.Count>0);
    int flows=clips.Count(c=>c!=null&&Available(c["flow"]));
    if(r.issues.Any(i=>i.code=="PS154")||clips.Length!=expected||baked!=expected||flows!=(start=="Init"?11:0))
        throw new InvalidDataException($"Expected all graph frames and flow maps. Found {baked}/{expected} graphs and {flows} flows. Run BakeSamples2D and wait for completion.");
    File.WriteAllText(trace?"Builds/latest-trace.txt":"Builds/latest-full.txt",root);
    return new{root,baked,flows,r.accepted,r.signatureVerified,r.packageBytes,r.textureLimit,r.objects,r.triangles,r.meshes,r.methods,
        scenes=entries.Length,errors=r.issues.Where(i=>i.severity=="error").Select(i=>i.code+" "+i.message).Distinct().Take(6),
        warnings=r.issues.Where(i=>i.severity=="warning").GroupBy(i=>i.code).ToDictionary(g=>g.Key,g=>g.Count())};
}finally{
    if(entries[0].path!=original){
        if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
        else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    }
}
