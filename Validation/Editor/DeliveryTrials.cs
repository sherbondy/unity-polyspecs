using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in a private SampleLab project.");

var dir = Path.GetFullPath("Builds/Delivery-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    var obj = new GameObject("Quay");
    obj.transform.position = new Vector3(0,0,.55f);
    obj.transform.rotation = Quaternion.Euler(0,30,0);
    obj.AddComponent<CrateDelivery>();
    var options = new PolySpecs.Editor.BuildOptions {
        packageId = "dev.polyspecs.tests.delivery", extension=Path.GetFullPath("Inputs/DeliveryTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    if(!report.accepted || !report.signatureVerified)return new {dir, report.Failed,report.issues};
    File.WriteAllText("Builds/latest-delivery.txt", dir);
    return new {dir, report.packageBytes,report.accepted,report.methods,report.issues,report.objects,report.textures};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
