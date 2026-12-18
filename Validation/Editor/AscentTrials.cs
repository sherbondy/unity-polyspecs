// Batch Edit Mode in a disposable Unity 6 3D Game Kit project.
// Copy AscentTrace.js into AgentScripts. Keep the exported game local.
using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;

var active = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling ||
    EditorUtility.scriptCompilationFailed || active.isDirty || SceneManager.sceneCount != 1 ||
    (active.path.Length == 0 && active.rootCount != 0))
    throw new InvalidOperationException("Run in a clean batch project.");
var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
if (scenes.Length == 0 || !scenes.All(File.Exists))
    throw new InvalidOperationException("Check the enabled scene list.");
if (active.path != scenes[0])
    EditorSceneManager.OpenScene(scenes[0], OpenSceneMode.Single);

var paths = Directory.GetFiles("Assets", "*.cs", SearchOption.AllDirectories)
    .Select(p => p.Replace('\\', '/')).OrderBy(p => p, StringComparer.Ordinal).ToArray();
string Hash(byte[] value)
{
    using (var sha = SHA256.Create())
        return BitConverter.ToString(sha.ComputeHash(value)).Replace("-", "").ToLowerInvariant();
}
var sources = string.Join("", paths.Select(p => Hash(File.ReadAllBytes(p)) + "  " + p + "\n"));
var packages = new[] { "com.unity.cinemachine", "com.unity.splines", "com.unity.postprocessing" };
var dir = Path.GetFullPath("Builds/Delivery-" + Guid.NewGuid().ToString("N"));
string observer = Path.GetFullPath("AgentScripts/AscentTrace.js");
var options = new BuildOptions {
    packageId = "dev.polyspecs.tests.ascent",
    includeBuildScenes = true,
    managedPackages = packages,
    gameView = true,
    // Local-only media origin for the Simulator. Publish the integrity-
    // checked pages under your own HTTPS origin before device testing.
    allowInsecureWeb = true,
    contentBaseUrl = "http://127.0.0.1:19866/media/",
    extension = observer,
    textureLimit = 128,
    fitTextures = false
};
var report = LensBuild.Build(dir, options);
if (!report.accepted || !report.signatureVerified)
    return new { dir, report.issues };
var summary = new
{
    scriptsInAssets = paths.Length,
    sourceDigest = Hash(Encoding.UTF8.GetBytes(sources)),
    sceneDigests = scenes.ToDictionary(p => p, p => Hash(File.ReadAllBytes(p))),
    observer = Hash(File.ReadAllBytes(observer)),
    packages
};
File.WriteAllText(dir + "/reference.json", JsonConvert.SerializeObject(summary));
File.WriteAllText("Builds/latest-delivery.txt", dir);
return new { dir, summary.scriptsInAssets, report.methods, report.packageBytes, report.signatureVerified,
    report.objects, report.meshes, report.textures, report.contentFiles, report.contentBytes };
