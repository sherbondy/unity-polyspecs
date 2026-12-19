using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var scene = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || SceneManager.sceneCount != 1 || scene.isDirty ||
    Application.productName != "PolySpecsEvents" || scene.path != "Assets/Recorder/InputRecorderSample.unity")
    throw new InvalidOperationException("Open Unity's unmodified InputRecorderSample in the isolated Events project.");

string dir = Path.GetFullPath("Builds/Recorder-" + Guid.NewGuid().ToString("N"));
var options = new PolySpecs.Editor.BuildOptions {
    apiUsageFrame = -1,
    packageId = "dev.polyspecs.tests.recorder",
    extension = Path.GetFullPath("Inputs/RecorderTrace.js")
};
var report = LensBuild.Build(dir, options);
if (!report.accepted || !report.signatureVerified)
    return new {dir,report.Failed,report.issues};
File.WriteAllText("Builds/latest-recorder.txt", dir);
return new {dir, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
