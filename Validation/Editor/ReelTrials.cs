using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using UnityEngine.Video;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath)) != "Films" || !Application.isBatchMode ||
    Application.isPlaying || active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount != 1)
    throw new InvalidOperationException("Use a clean scene in the private Films project.");

string dir = Path.GetFullPath("Builds/Reel-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    var panel = GameObject.CreatePrimitive(PrimitiveType.Quad);
    panel.name = "Screen";
    panel.transform.position = new Vector3(0, 0, 1.5f);
    panel.transform.localScale = new Vector3(0.8f, 0.45f, 1);
    var controller = new GameObject("Reel");
    var probe = controller.AddComponent<ReelTrial>();
    probe.view = camera;
    probe.pattern = AssetDatabase.LoadAssetAtPath<VideoClip>("Assets/Patterns/Crossing.mp4");
    probe.tone = AssetDatabase.LoadAssetAtPath<VideoClip>("Assets/Patterns/Echo.mp4");
    probe.speaker = panel.AddComponent<AudioSource>();
    probe.speaker.playOnAwake = false;
    probe.speaker.mute = true;
    probe.panel = panel.GetComponent<Renderer>();
    var v = probe.screen = panel.AddComponent<VideoPlayer>();
    v.playOnAwake = false;
    v.renderMode = VideoRenderMode.MaterialOverride;
    v.targetMaterialRenderer = probe.panel;
    v.targetMaterialProperty = "_MainTex";
    v.audioOutputMode = VideoAudioOutputMode.None;
    v.clip = probe.pattern;
    var standby = probe.standby = panel.AddComponent<VideoPlayer>();
    standby.playOnAwake = false;
    standby.renderMode = VideoRenderMode.APIOnly;
    standby.audioOutputMode = VideoAudioOutputMode.None;
    standby.clip = probe.tone;
    var options = new PolySpecs.Editor.BuildOptions {
        apiUsageFrame = -1,
        gameView = true,
        displayAspect = 16f/9,
        packageId = "dev.polyspecs.tests.reel",
        extension = Path.GetFullPath("Inputs/ReelTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new {dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-reel.txt", dir);
    return new {dir, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
