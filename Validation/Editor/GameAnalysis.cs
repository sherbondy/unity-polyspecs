// In a disposable copy of a project with a clean, saved entry scene,
// run in batch Edit Mode. The full report remains local.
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
var registered = UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages().Select(p => p.name).ToArray();
var packages = new[] { "com.unity.cinemachine", "com.unity.splines", "com.unity.postprocessing" }
    .Where(p => registered.Contains(p)).ToArray();
var report = LensBuild.Analyze(new BuildOptions
{
    packageId = "dev.polyspecs.tests.analysis",
    includeBuildScenes = true,
    managedPackages = packages
});
if (report.scene != Path.GetFileNameWithoutExtension(scenes[0]) ||
    report.objects == 0 || report.methods == 0)
    throw new InvalidOperationException("Analysis did not reach the saved player scripts.");
var summary = new
{
    report.unity,
    report.playerTarget,
    scenes,
    packages,
    scriptsInAssets = paths.Length,
    sourceDigest = Hash(Encoding.UTF8.GetBytes(sources)),
    report.objects,
    report.meshes,
    report.triangles,
    report.scripts,
    report.methods,
    report.managedMethods,
    errors = report.issues.Where(i => i.severity == "error").GroupBy(i => i.code)
        .OrderBy(g => g.Key).ToDictionary(g => g.Key, g => g.Count()),
    warnings = report.issues.Where(i => i.severity == "warning").GroupBy(i => i.code)
        .OrderBy(g => g.Key).ToDictionary(g => g.Key, g => g.Count())
};
string dir = Path.GetFullPath("Builds/Analysis-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
File.WriteAllText(Path.Combine(dir, "report.json"), JsonConvert.SerializeObject(report, Formatting.Indented));
File.WriteAllText(Path.Combine(dir, "summary.json"), JsonConvert.SerializeObject(summary, Formatting.Indented));
return new { dir, report.scene, report.methods, summary.errors, summary.sourceDigest };
