using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using AssetDatabase=UnityEditor.AssetDatabase;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Arcade.Editor;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var initial=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    initial.isDirty||SceneManager.sceneCount!=1||string.IsNullOrEmpty(initial.path))
    throw new InvalidOperationException("Expected a clean, saved SampleLab scene.");
var packages=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages()
    .Where(p=>p.name.StartsWith("com.polyspecs.")).OrderBy(p=>p.name).ToArray();
if(packages.Length!=3||packages.Any(p=>p.source.ToString()!="LocalTarball")||packages.Select(p=>p.version).Distinct().Count()!=1)
    throw new InvalidOperationException("Install all three tarballs first.");
var initialPath=initial.path;
const string arcade="Assets/PolySpecs Arcade";
var before=AssetDatabase.IsValidFolder(arcade)?AssetDatabase.GetSubFolders(arcade):Array.Empty<string>();
var path=ArcadeBuilder.PhotoJournal();
string generated=Path.GetDirectoryName(path).Replace('\\','/');
if(!File.Exists(path)||SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Check the generated Field Notes scene.");
var saved=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
var trial=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
SceneManager.SetActiveScene(trial);
List<ScriptableRendererFeature> features=null;
HarborGradeFeature feature=null;
Material material=null;
var source=Path.GetFullPath("Temp/PolySpecsHarbor-"+Guid.NewGuid().ToString("N")+".js");
try{
    var renderer=((UniversalRenderPipelineAsset)GraphicsSettings.currentRenderPipeline).scriptableRenderer;
    features=(List<ScriptableRendererFeature>)typeof(ScriptableRenderer)
        .GetProperty("rendererFeatures",BindingFlags.Instance|BindingFlags.NonPublic).GetValue(renderer);
    var shader=Shader.Find("PolySpecs Checks/HarborGrade");
    if(!shader)throw new InvalidOperationException("Stage Harbor Grade.");
    material=new Material(shader){name="Harbor Grade"};
    material.SetFloat("_Curve",.8f);
    material.SetFloat("_Spread",.66f);
    new GameObject("Harbor fade").AddComponent<HarborFade>().grade=material;
    feature=ScriptableObject.CreateInstance<HarborGradeFeature>();
    feature.name="Harbor Grade";
    feature.material=material;
    feature.Create();
    features.Add(feature);
    var dir=Path.GetFullPath("Builds/Harbor-"+Guid.NewGuid().ToString("N"));
    File.WriteAllText(source,File.ReadAllText("Inputs/FieldNotesTrace.js")+"\n"+File.ReadAllText("Inputs/HarborTrace.js"));
    var report=LensBuild.Build(dir,new BuildOptions{packageId="dev.polyspecs.tests.harbor",extension=source});
    if(!report.accepted||!report.signatureVerified||!report.rendererFeatures.Contains("HarborGradeFeature (script)")||
        !report.issues.Any(d=>d.code=="PS193"&&d.message.Contains("_Strength")))
        throw new InvalidOperationException(report.ToJson());
    File.WriteAllText("Builds/latest-harbor.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.objects,report.rendererFeatures};
}finally{
    if(feature){features.Remove(feature);feature.Dispose();Object.DestroyImmediate(feature);}
    if(material)Object.DestroyImmediate(material);
    SceneManager.SetActiveScene(saved);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.OpenScene(initialPath);
    if(File.Exists(source))File.Delete(source);
    if(Path.GetDirectoryName(generated)?.Replace('\\','/')==arcade&&
        !before.Contains(generated,StringComparer.OrdinalIgnoreCase)&&!AssetDatabase.DeleteAsset(generated))
        throw new IOException("Could not remove the generated Field Notes copy.");
}
