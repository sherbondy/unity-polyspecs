using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in a private SampleLab project.");

var dir = Path.GetFullPath("Builds/Address-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    var obj = new GameObject("Quay");
    obj.transform.position = new Vector3(.02f,.03f,.09f);
    obj.transform.rotation = Quaternion.Euler(0,30,0);
    var probe = obj.AddComponent<AddressTrial>();
    probe.crate = new AssetReferenceGameObject(AssetDatabase.AssetPathToGUID("Assets/PolySpecsAddressTest/Crate.prefab"));
    var options = new PolySpecs.Editor.BuildOptions {
        packageId = "dev.polyspecs.tests.address", extension=Path.GetFullPath("Inputs/AddressTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    if(!report.accepted || !report.signatureVerified)return new {dir, report.Failed,report.issues};
    File.WriteAllText("Builds/latest-address.txt", dir);
    return new {dir, report.packageBytes,report.accepted,report.methods,report.issues,report.objects,report.textures};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
