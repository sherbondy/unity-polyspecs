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

string dir = Path.GetFullPath("Builds/Projector-" + Guid.NewGuid().ToString("N"));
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
    var controller = new GameObject("Projector");
    var probe = controller.AddComponent<ProjectorTrial>();
    var port = int.Parse(File.ReadAllText("Inputs/film-port.txt"));
    if (port < 1024 || port > 65535) throw new System.Exception("Start the film lab on loopback first.");
    probe.origin = "http://127.0.0.1:" + port;
    probe.screen = panel.GetComponent<Renderer>();
    var v = probe.video = panel.AddComponent<VideoPlayer>();
    v.playOnAwake = false;
    v.renderMode = VideoRenderMode.RenderTexture;
    v.audioOutputMode = VideoAudioOutputMode.None;
    v.url = probe.origin + "/Crossing.mp4";
    var options = new PolySpecs.Editor.BuildOptions {
        apiUsageFrame = -1,
        allowInsecureWeb = true,
        webOrigins = probe.origin,
        gameView = true,
        displayAspect = 16f/9,
        packageId = "dev.polyspecs.tests.projector",
        extension = Path.GetFullPath("Inputs/ProjectorTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new {dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-projector.txt", dir);
    return new {dir, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
