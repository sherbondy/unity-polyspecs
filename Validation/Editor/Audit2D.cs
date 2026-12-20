// Run with Unity Pipeline in a disposable local project after importing the
// complete Unity sample. Produces private per-scene reports and a count-only
// summary. Does not modify or save any source scene.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Newtonsoft.Json;

if(Application.isPlaying||VfxBaker.Busy||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Open a disposable project in Edit Mode with one clean scene.");
// Identify the package Unity actually resolved, even for two release
// candidates with the same version. Local project paths stay private.
var package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(LensBuild).Assembly);
if(package==null||package.name!="com.polyspecs.bridge")throw new InvalidOperationException("Verify the bridge package.");
var bindingFile=Path.Combine(package.resolvedPath,"Runtime~","bindings.json");
string digest;
using(var algorithm=System.Security.Cryptography.SHA256.Create())
    digest=BitConverter.ToString(algorithm.ComputeHash(File.ReadAllBytes(bindingFile))).Replace("-","").ToLowerInvariant();
var sdk=new{release=package.version,bindings=digest};
var original=SceneManager.GetActiveScene().path;
var dir="Builds/2D-Survey-"+Guid.NewGuid().ToString("N");
var list=new List<object>();
var scenes=EditorBuildSettings.scenes.Where(scene=>scene.enabled).ToArray();
if(scenes.Length==0||scenes.Any(scene=>!File.Exists(scene.path)||scene.path.EndsWith("/SampleScene.unity")))
    throw new InvalidOperationException("Verify build scene references. The template scene GUID can take the place of a sample level.");
Directory.CreateDirectory(dir);
try{
    foreach(var item in scenes){
        var scene=EditorSceneManager.OpenScene(item.path,OpenSceneMode.Single);
        var all=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Component>(true)).ToArray();
        var types=all.Where(c=>c).Select(c=>c.GetType().Name).GroupBy(x=>x).ToDictionary(x=>x.Key,x=>x.Count());
        var reports=new List<object>();
        foreach(var mode in new[]{BuildMode.Standalone,BuildMode.GeometryOnly}){
            try{
                var test=LensBuild.Analyze(new BuildOptions{mode=mode,includeAudio=true});
                reports.Add(new{test.mode,test.objects,test.meshes,test.triangles,test.textures,test.scripts,test.methods,
                    errors=test.issues.Count(i=>i.severity=="error"),warnings=test.issues.Count(i=>i.severity=="warning"),
                    diagnostics=test.issues.GroupBy(i=>i.code).OrderBy(g=>g.Key).ToDictionary(g=>g.Key,g=>g.Count())});
                File.WriteAllText(Path.Combine(dir,scene.name+"-"+mode+".json"),test.ToJson());
            }catch(Exception ex){
                File.WriteAllText(Path.Combine(dir,scene.name+"-"+mode+".txt"),ex.ToString());
                reports.Add(new{mode=mode.ToString(),exception=ex.GetType().Name});
            }
        }
        File.WriteAllText(Path.Combine(dir,scene.name+"-components.json"),JsonConvert.SerializeObject(types,Formatting.Indented));
        list.Add(new{scene=scene.name,missing=all.Count(c=>!c),objects=all.OfType<Transform>().Count(),
            scripts=all.OfType<MonoBehaviour>().Count(),cameras=all.OfType<Camera>().Count(),reports});
    }
    File.WriteAllText(Path.Combine(dir,"results.json"),JsonConvert.SerializeObject(new{unity=Application.unityVersion,sdk,
        urp=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages().FirstOrDefault(p=>p.name=="com.unity.render-pipelines.universal")?.version,
        results=list},Formatting.Indented));
    File.WriteAllText("Builds/latest-2d-survey.txt",Path.GetFullPath(dir));
    return new{dir,scenes=list.Count};
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
}
