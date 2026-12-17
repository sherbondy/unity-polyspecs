// Copy RosterTrial, PortsTrial, PortTrial, SwitchTrial, UserTrial and
// ProcessorTrial from Validation/Runtime to Assets. Place PairingTrace.js
// in AgentScripts. The probe feeds devices exclusively in this test scene.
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
string path = Path.GetFullPath("Builds/pairing-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var cam = new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag = "MainCamera";

    T Client<T>() where T : MonoBehaviour
    {
        var go = new GameObject(typeof(T).Name);
        go.SetActive(false);
        return go.AddComponent<T>();
    }
    UnityEngine.InputSystem.PlayerInput Make(string name, string scheme)
    {
        var holder = new GameObject(name);
        holder.SetActive(false);
        var player = holder.AddComponent<UnityEngine.InputSystem.PlayerInput>();
        player.actions = UnityEngine.InputSystem.InputActionAsset.FromJson(@"{""name"":""Time Trial"",""maps"":[{""name"":""Drive"",""actions"":[{""name"":""Go"",""type"":""Value"",""expectedControlType"":""Axis""}],""bindings"":[{""action"":""Go"",""path"":""<Keyboard>/w"",""groups"":""Keys""},{""action"":""Go"",""path"":""<Gamepad>/buttonSouth"",""groups"":""Pad""}]}],""controlSchemes"":[{""name"":""Keyboard"",""bindingGroup"":""Keys"",""devices"":[{""devicePath"":""<Keyboard>""}]},{""name"":""Pad"",""bindingGroup"":""Pad"",""devices"":[{""devicePath"":""<Gamepad>""}]}]}");
        player.defaultControlScheme = scheme;
        player.defaultActionMap = "Drive";
        player.neverAutoSwitchControlSchemes = true;
        player.notificationBehavior = UnityEngine.InputSystem.PlayerNotifications.InvokeCSharpEvents;
        return player;
    }
    Client<SwitchTrial>().template = Make("Switch", "Keyboard");
    Client<RosterTrial>().template = Make("Template", "Keyboard");
    var notifications = Client<PortsTrial>();
    notifications.template = Make("Signals", "Pad");
    notifications.port = notifications.template.gameObject.AddComponent<PortTrial>();
    notifications.child = new GameObject("Child").AddComponent<PortTrial>();
    notifications.child.transform.SetParent(notifications.port.transform, false);
    Client<UserTrial>();
    Client<ProcessorTrial>();
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.pairing",
        includeBuildScenes = false,
        apiUsageFrame = 75,
        extension = Path.GetFullPath("AgentScripts/PairingTrace.js")
    };
    var r = LensBuild.Build(path, options);
    if (!r.accepted || !r.signatureVerified)
        throw new InvalidDataException("Inspect " + Path.Combine(path, "report.json"));
    File.WriteAllText("Builds/latest-pairing.txt", path);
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
}
