using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.AddressableAssets;
using UnityEditor.AddressableAssets.Settings.GroupSchemas;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in a private SampleLab project.");

var dir = Path.GetFullPath("Builds/Lookup-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    var obj = new GameObject("Lookup");
    obj.transform.position = new Vector3(.02f,.03f,.09f);
    obj.transform.rotation = Quaternion.Euler(0,30,0);
    var probe = obj.AddComponent<AddressLookup>();
    probe.crate = new AssetReferenceGameObject(AssetDatabase.AssetPathToGUID("Assets/PolySpecsAddressTest/Crate.prefab"));
    var options = new PolySpecs.Editor.BuildOptions {
        packageId = "dev.polyspecs.tests.lookup", extension=Path.GetFullPath("Inputs/LookupTrace.js")
    };
    var settings = AddressableAssetSettingsDefaultObject.Settings;
    var group = settings.DefaultGroup;
    if (group.entries.Count!=3||group.entries.Any(e=>!e.AssetPath.StartsWith("Assets/PolySpecsAddressTest/",StringComparison.Ordinal)))
        throw new InvalidOperationException("Use only AddressSetupTrials entries.");
    var schema = group.GetSchema<BundledAssetGroupSchema>();
    void Reject(string reason)
    {
        var preflight = LensBuild.Analyze(options);
        if (!preflight.Failed || !preflight.issues.Any(i=>i.code=="PS198"))
            throw new InvalidOperationException("Expected PS198 for "+reason+" "+preflight.ToJson());
    }
    foreach (var keys in new[]{ "", "  ; ;  " })
    {
        options.addressableKeys = keys;
        var survey = LensBuild.Analyze(options);
        if (survey.Failed || !survey.issues.Any(i=>i.code=="PS486"))
            throw new InvalidOperationException("Expected a complete local catalog for computed keys. "+survey.ToJson());
    }
    options.addressableKeys = "supply/ink; supply/ink";
    bool included = schema.IncludeInBuild;
    var original = schema.LoadPath.Id;
    try
    {
        schema.IncludeInBuild=false;
        Reject("excluded group");
        schema.IncludeInBuild=true;
        schema.LoadPath.SetVariableByName(settings,"Remote.LoadPath");
        Reject("remote load path");
    }
    finally
    {
        schema.IncludeInBuild=included;
        schema.LoadPath.SetVariableById(settings,original);
        AssetDatabase.SaveAssets();
    }
    var report = LensBuild.Build(dir, options);
    if(!report.accepted || !report.signatureVerified)return new {dir, report.Failed,report.issues};
    File.WriteAllText("Builds/latest-lookup.txt", dir);
    return new {dir, report.packageBytes,report.accepted,report.methods,report.issues,report.objects,report.textures};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
