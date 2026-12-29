using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Octets/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Octets project.");
var lastPath = last.path;
const string source = "Assets/OctetsClient.unity";
const string client="Octets";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
const string tablePath = "Assets/PolySpecsRecords.bytes";
bool wroteTable=false;
const string keysRoot = "Assets/PolySpecsRecords";
bool createdRoot = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<OctetsTrial>();
    if (File.Exists(tablePath)) throw new InvalidOperationException("Table already exists.");
    File.WriteAllBytes(tablePath,new byte[]{65,66,67,68,0,0,1,0,10,20,30,40,255,255,242,131});
    wroteTable = true;
    AssetDatabase.ImportAsset(tablePath,ImportAssetOptions.ForceSynchronousImport);
    trial.table = AssetDatabase.LoadAssetAtPath<TextAsset>(tablePath);
    if(!trial.table)throw new InvalidOperationException("Missing packed table.");
    if (File.Exists(keysRoot) || Directory.Exists(keysRoot) || File.Exists(keysRoot+".meta"))
        throw new InvalidOperationException("Temporary asset path occupied.");
    Directory.CreateDirectory(keysRoot);
    createdRoot = true;
    const string leaf = keysRoot + "/Resources/PolySpecsTables/";
    Directory.CreateDirectory(leaf + "Day");
    Directory.CreateDirectory(leaf + "Night");
    File.WriteAllBytes(leaf+"Day/Main.bytes",new byte[]{14,21});
    File.WriteAllBytes(leaf+"Night/Main.bytes",new byte[]{38,55});
    File.WriteAllBytes(leaf+"TextAsset.bytes",new byte[]{76,93});
    File.WriteAllBytes(leaf+"Spare.bytes",new byte[]{99,99});
    AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
    if (!AssetDatabase.LoadAssetAtPath<TextAsset>(leaf+"Spare.bytes"))
        throw new InvalidOperationException("Resource controls absent.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/OctetsTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_OCTETS_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (wroteTable && !AssetDatabase.DeleteAsset(tablePath)) throw new InvalidOperationException("Temporary table could not be retired.");
    if (createdRoot && !AssetDatabase.DeleteAsset(keysRoot)) throw new InvalidOperationException("Temporary Resources tree could not be retired.");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
