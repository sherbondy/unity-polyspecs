using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var scene = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || SceneManager.sceneCount != 1 || scene.isDirty ||
    Application.productName != "TouchSamples" || scene.path != "Assets/Demo/Scenes/Menu.unity")
    throw new InvalidOperationException("Open the original menu in a clean Touch Samples batch editor.");
var levels = EditorBuildSettings.scenes.Where(s=>s.enabled).Select(s=>Path.GetFileNameWithoutExtension(s.path));
if (!levels.SequenceEqual(new[]{"Menu","Drawing","Rolling","Swiping","Tapping"}))
    throw new InvalidOperationException("Use the build scenes from the published sample.");
var dir=Path.GetFullPath("Builds/Contact-"+Guid.NewGuid().ToString("N"));
var options = new PolySpecs.Editor.BuildOptions {
    packageId = "dev.polyspecs.tests.contact",
    gameView = true, displayAspect = 16f/9, includeAudio = true,
    includeBuildScenes = true, apiUsageFrame = -1,
    // Exercise the installed package's C# camera pipeline on the original scenes.
    managedPackages = new[]{"com.unity.cinemachine","com.unity.splines"},
    recordFrameIntervals = true,
    extension = Path.GetFullPath("Inputs/ContactTrace.js")
};
var report=LensBuild.Build(dir, options);
if(!report.accepted || !report.signatureVerified)
    return new {dir,report.Failed,issues=report.issues.Where(i=>i.severity=="error").Take(8).ToArray()};
File.WriteAllText("Builds/latest-contact.txt",dir);
return new {dir, report.packageBytes, report.methods, report.objects, issues=report.issues.Select(i=>i.code).ToArray()};
