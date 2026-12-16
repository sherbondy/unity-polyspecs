// Companion experiment only. Build a second copy of the four-scene
// project with the three empty DayCycleHandler references assigned in
// the Inspector. Keep the original scenes, scripts and test results intact.
using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using HappyHarvest;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

const string house="Assets/HappyHarvest/Scenes/House_Interior.unity";
const string farm="Assets/HappyHarvest/Scenes/Farm_Outdoor.unity";
const string source="Assets/HappyHarvest/Scripts/DayCycleHandler.cs";
var initial=SceneManager.GetActiveScene();
var scenes=EditorBuildSettings.scenes;
var enabled=scenes.Where(s=>s.enabled).Select(s=>s.path).ToArray();
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/TwoD/Harvest/Assets")||
    EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||VfxBaker.Busy||
    SceneManager.sceneCount!=1||initial.isDirty||enabled.Length!=4||!enabled.Contains(house)||!enabled.Contains(farm)||
    initial.path!=enabled[0]||Path.GetFileName(initial.path)!="MainMenu.unity")
    throw new InvalidOperationException("Use the clean private Harvest lab at MainMenu after BakeSamples2D.");

string Digest(string path)
{
    using var sum=SHA256.Create();
    return BitConverter.ToString(sum.ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
}
var before=enabled.Append(source).ToDictionary(x=>x,Digest);
DayCycleHandler Cycle(Scene s)=>s.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<DayCycleHandler>(true)).Single();
string id=Guid.NewGuid().ToString("N");
string folder="Assets/HouseStudy_"+id;
string copy=folder+"/House_Interior.unity";
string output=Path.GetFullPath("Builds/Full-"+id);
string replay=Path.GetFullPath("Builds/Trace-"+id);
var room=default(Scene);
var outside=default(Scene);
var switched=false;
if(AssetDatabase.IsValidFolder(folder)||Directory.Exists(folder))throw new IOException("Expected a fresh study folder.");
try
{
    var guid=AssetDatabase.CreateFolder("Assets",Path.GetFileName(folder));
    if(AssetDatabase.GUIDToAssetPath(guid)!=folder||!AssetDatabase.CopyAsset(house,copy))
        throw new IOException("Could not create an independent copy of the house scene.");
    // The farm is only a source for two rim lights. Remove its global
    // light from URP registration in this temporary preview before the
    // house opens. Neither level ever contains two global lights at runtime.
    outside=EditorSceneManager.OpenPreviewScene(farm);
    var example=Cycle(outside);
    if(!example.AmbientLight||example.AmbientLight.lightType!=Light2D.LightType.Global)
        throw new InvalidOperationException("Review the farm lighting setup.");
    example.AmbientLight.enabled=false;
    room=EditorSceneManager.OpenScene(copy,OpenSceneMode.Additive);
    var handler=Cycle(room);
    if(!handler.DayLight||!handler.NightLight||!handler.LightsRoot||
       handler.AmbientLight||handler.SunRimLight||handler.MoonRimLight)
        throw new InvalidOperationException("The three house assignments have changed.");
    Light2D Rim(Light2D model)
    {
        if(!model||!model.isActiveAndEnabled||model.transform.parent!=example.LightsRoot||
           model.gameObject.GetComponentCount()!=2||model.transform.childCount!=0)
            throw new InvalidOperationException("Review the source rim light hierarchy.");
        var go=new GameObject(model.name);
        SceneManager.MoveGameObjectToScene(go,room);
        go.transform.SetParent(handler.LightsRoot,false);
        go.transform.localPosition=model.transform.localPosition;
        go.transform.localRotation=model.transform.localRotation;
        go.transform.localScale=model.transform.localScale;
        var light=go.AddComponent<Light2D>();
        EditorUtility.CopySerialized(model,light);
        return light;
    }
    handler.AmbientLight=room.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<Light2D>(true))
        .Single(l=>l.lightType==Light2D.LightType.Global&&l.isActiveAndEnabled&&l.blendStyleIndex==0);
    handler.SunRimLight=Rim(example.SunRimLight);
    handler.MoonRimLight=Rim(example.MoonRimLight);
    EditorUtility.SetDirty(handler);
    PrefabUtility.RecordPrefabInstancePropertyModifications(handler);
    EditorSceneManager.ClosePreviewScene(outside);
    EditorSceneManager.MarkSceneDirty(room);
    if(!EditorSceneManager.SaveScene(room))throw new IOException("Could not save the disposable house copy.");
    EditorSceneManager.CloseScene(room,true);
    room=EditorSceneManager.OpenScene(copy,OpenSceneMode.Additive);
    var fresh=Cycle(room);
    var lights=new[]{fresh.DayLight,fresh.NightLight,fresh.AmbientLight,fresh.SunRimLight,fresh.MoonRimLight};
    if(lights.Any(l=>!l||l.gameObject.scene!=room||!l.isActiveAndEnabled)||lights.Distinct().Count()!=5)
        throw new InvalidDataException("All five serialized lights must be distinct, local and enabled.");
    var names=lights.Skip(2).Select(l=>l.name).ToArray();
    EditorSceneManager.CloseScene(room,true);
    SceneManager.SetActiveScene(initial);
    switched=true;
    EditorBuildSettings.scenes=scenes.Select(s=>s.path==house?new EditorBuildSettingsScene(copy,s.enabled):s).ToArray();
    if(SceneUtility.GetBuildIndexByScenePath(copy)!=Array.IndexOf(enabled,house))
        throw new InvalidDataException("The house build index changed.");
    object Build(string path,bool observe)
    {
        var options=new BuildOptions{includeBuildScenes=true,includeAudio=false,textureLimit=2048,screenKeys="Q E F5 F9",
            packageId="dev.polyspecs.trial.houseassigned"};
        if(observe)options.extension=Path.GetFullPath("AgentScripts/FarmTrace.js");
        var r=LensBuild.Build(path,options);
        if(!r.accepted||!r.signatureVerified||r.packageBytes>BuildOptions.MaximumBytes||
            r.issues.Any(i=>i.code=="PS154")||r.issues.Count(i=>i.code=="PS155")!=30)
            throw new InvalidDataException("Check the assigned-light export in "+path);
        return new{r.packageBytes,r.methods,r.objects,r.scripts,r.sha256};
    }
    var launch=Build(output,false);
    var trace=Build(replay,true);
    foreach(string f in new[]{"scene.json","methods.js"})
        if(Digest(Path.Combine(output,f))!=Digest(Path.Combine(replay,f)))
            throw new InvalidDataException("The two exports disagree on "+f);
    File.WriteAllText("Builds/latest-assigned.txt",output);
    File.WriteAllText("Builds/latest-assignedtrace.txt",replay);
    return new{names,launch,trace};
}
finally
{
    if(switched)EditorBuildSettings.scenes=scenes;
    if(outside.IsValid()&&outside.isLoaded)EditorSceneManager.ClosePreviewScene(outside);
    if(room.IsValid()&&room.isLoaded&&room.path==copy)EditorSceneManager.CloseScene(room,true);
    if(AssetDatabase.IsValidFolder(folder)&&!Directory.EnumerateFiles(folder).Any(f=>f!=copy&&f!=copy+".meta"))
        AssetDatabase.DeleteAsset(folder);
    if(before.Any(kv=>Digest(kv.Key)!=kv.Value)||!EditorBuildSettings.scenes.Where(s=>s.enabled).Select(s=>s.path).SequenceEqual(enabled))
        throw new InvalidDataException("Source or build settings changed during the experiment.");
}
