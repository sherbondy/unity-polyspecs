// Run through the Unity Pipeline in a fresh copy of the unpacked Arcade starter.
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using System.Linq;
using System.Collections.Generic;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
if(EditorApplication.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
   SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new System.Exception("Start in Edit Mode with one clean scene.");
var packages=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages()
    .Where(p=>p.name.StartsWith("com.polyspecs.")).OrderBy(p=>p.name)
    .Select(p=>new {p.name,p.version,source=p.source.ToString()}).ToArray();
if(packages.Length!=3||packages.Any(p=>p.source!="Embedded")||packages.Select(p=>p.version).Distinct().Count()!=1)
    throw new System.Exception("Expected three embedded PolySpecs packages of one version.");
var scenes=new List<object>();
var original=SceneManager.GetActiveScene().path;
try
{
    foreach(var item in EditorBuildSettings.scenes)
    {
        var scene=EditorSceneManager.OpenScene(item.path);
        var go=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Transform>(true)).ToArray();
        var missing=go.Sum(v=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(v.gameObject));
        var broken=new List<string>();
        foreach(var tr in go)
        foreach(var c in tr.GetComponents<Component>())
        {
            if(!c)continue;
            using(var obj=new SerializedObject(c))
            using(var prop=obj.GetIterator())
                while(prop.Next(true))
                    if(prop.propertyType==SerializedPropertyType.ObjectReference&&
                       prop.objectReferenceValue==null&&prop.objectReferenceEntityIdValue!=EntityId.None)
                        broken.Add(tr.name+"."+c.GetType().Name+"."+prop.propertyPath);
        }
        bool desk=scene.name=="Ferry Desk";
        var report=LensBuild.Analyze(new BuildOptions{packageId="dev.polyspecs.starter"});
        var expected=new List<string>();
        // The original XRI runtime looks up its settings by type. Require
        // exactly one such asset and reject a wider Resources dependency.
        if(scene.name is "Cloud Post" or "Hand Lab" or "Beacon Atlas" or
            "Pocket Rail" or "Glowbrook" or "Field Notes")
        {
            var settings=report.issues.Where(i=>i.code=="PS325").ToArray();
            if(settings.Length!=1||settings[0].path!="Resources/XR.Interaction.Toolkit.XRInteractionRuntimeSettings"||
                !settings[0].message.StartsWith("A runtime path retains 1 matching Resources entries.",System.StringComparison.Ordinal))
                throw new System.Exception("Check XRI runtime settings in "+scene.name);
            expected.Add("warning PS325");
        }
        if(desk)expected.Add("warning PS146");
        if(scene.name=="Beacon Atlas")expected.Add("warning PS334");
        if(scene.name=="Echo Keys")expected.Add("warning PS369");
        if(report.rendererFeatures.Any(f=>f.EndsWith("ScreenSpaceAmbientOcclusion (depth approximation)",System.StringComparison.Ordinal)))
            expected.Add("warning PS329");
        if(report.assets.TryGetValue("environment/Default-Skybox-Cubemap",out var bytes))
        {
            if(bytes!=32*64*64)throw new System.Exception("Unexpected default environment size");
            expected.Add("warning PS452");
        }
        if(!report.issues.Select(i=>i.severity+" "+i.code).SequenceEqual(expected))
            throw new System.Exception("Unexpected starter diagnostic in "+scene.name+". "+
                string.Join(", ",report.issues.Select(i=>i.severity+" "+i.code+" "+i.path)));
        if(report.Failed||scene.isDirty||missing!=0||broken.Count!=0)
            throw new System.Exception(report.scene+" "+missing+" missing scripts. "+string.Join(", ",broken.Take(15))+" "+string.Join(", ",report.issues.Select(i=>i.code)));
        scenes.Add(new{report.scene,report.objects,report.methods,profile=QualitySettings.names[QualitySettings.GetQualityLevel()],missingScripts=missing,brokenComponentReferences=broken.Count,diagnostics=report.issues.Count,codes=report.issues.Select(i=>i.code).ToArray()});
    }
    return new {unity=Application.unityVersion,packages,scenes};
}
finally
{
    if(!string.IsNullOrEmpty(original)&&!SceneManager.GetActiveScene().isDirty)
        EditorSceneManager.OpenScene(original);
}
