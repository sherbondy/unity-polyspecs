// Use a clean Unity 6.2 test project. Copy the RoutesCore and RoutesTracks
// folders from Validation/Assemblies to Assets. Include Fixtures/PlayerData/Resources,
// the eight Runtime clients below plus ScoreRecord.cs and ReferenceCatalog.cs. Copy PlayerDataTrace.js
// into AgentScripts. Use the player compilation target enabled by LensBuild.
// Run this in batch Edit Mode.
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling ||
    EditorUtility.scriptCompilationFailed || previous.isDirty || SceneManager.sceneCount != 1 ||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string path = Path.GetFullPath("Builds/playerdata-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var catalog = ScriptableObject.CreateInstance<ReferenceCatalog>();
try
{
    var cam = new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var client = new GameObject("Client").AddComponent<ReferenceTrial>();
    var child = new GameObject("Prop").transform;
    var dest = new GameObject("Hand").transform;
    child.SetParent(client.transform, false);
    dest.SetParent(client.transform, false);
    dest.localPosition = new Vector3(1, -1, 1);
    child.localPosition = Vector3.up;
    catalog.name = "Inventory";
    catalog.number = 41;
    catalog.entries = new System.Collections.Generic.List<ReferenceCatalog> { catalog, null, catalog };
    client.catalog = catalog;
    client.attachments = new[] { child, null, child };
    client.child = child;
    client.destination = dest;
    UnityEditor.Events.UnityEventTools.AddObjectPersistentListener<Transform>(client.changed, child.SetParent, dest);
    client.changed.SetPersistentListenerState(0, UnityEngine.Events.UnityEventCallState.EditorAndRuntime);
    var add = new ReferenceTrial.Add { amount = 3 };
    var multiply = new ReferenceTrial.Multiply { amount = 4 };
    add.next = multiply;
    multiply.next = add;
    client.head = add;
    client.steps = new ReferenceTrial.IRule[] { add, null, multiply };
    client.sequence = new System.Collections.Generic.List<ReferenceTrial.Rule> { add, multiply, null, add };
    client.pair = new ReferenceTrial.Pair { first = add, second = multiply };
    UnityEditor.Events.UnityEventTools.AddIntPersistentListener(multiply.applied, client.Capture, 37);
    multiply.applied.SetPersistentListenerState(0, UnityEngine.Events.UnityEventCallState.EditorAndRuntime);
    new GameObject("RoutesTrial").AddComponent<RoutesTrial>();
    new GameObject("DirectoryTrial").AddComponent<DirectoryTrial>();
    new GameObject("HudTrial").AddComponent<HudTrial>();
    new GameObject("MeshSprayTrial").AddComponent<MeshSprayTrial>();
    new GameObject("MeterTrial").AddComponent<MeterTrial>();
    new GameObject("ScoreProbe").AddComponent<ScoreProbe>();
    new GameObject("TreeProbe").AddComponent<TreeProbe>();
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.playerdata",
        includeBuildScenes = false,
        launchArguments = new[] { "-stage", "The Bay", "" },
        apiUsageFrame = 75,
        extension = Path.GetFullPath("AgentScripts/PlayerDataTrace.js")
    };
    var r = LensBuild.Build(path, options);
    if (!r.accepted || !r.signatureVerified)
        throw new InvalidDataException("Inspect " + Path.Combine(path, "report.json"));
    File.WriteAllText("Builds/latest-playerdata.txt", path);
    return new
    {
        r.methods,
        r.signatureVerified,
        r.packageBytes
    };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    Object.DestroyImmediate(catalog);
}
