using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Itinerary/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/LibraryTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Itinerary project.");
var lastPath = last.path;
const string source = "Assets/ItineraryClient.unity";
const string client="Itinerary";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
string work = "Assets/WaybillAssets-" + Guid.NewGuid().ToString("N");
if(Directory.Exists(work)||File.Exists(work)||File.Exists(work+".meta")) throw new IOException("Reserved trial folder exists.");
string output=dir+"-bundles";
if(Directory.Exists(output)||File.Exists(output))throw new IOException("Reserved bundle output exists.");
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<ItineraryTrial>();
    Directory.CreateDirectory(work + "/Resources");
    string origin=work+"/Resources/routes.bytes",north=work+"/north.txt",south=work+"/south.txt";
    File.WriteAllBytes(origin,new byte[]{3,12,29,100,0,255});
    File.WriteAllText(north,"Northern quay");
    File.WriteAllText(south,"South pier");
    AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
    Directory.CreateDirectory(output);
    var plan = new [] { new AssetBundleBuild { assetBundleName="coast",assetNames=new[]{north,south},
        addressableNames=new[]{"assets/routes/north.txt","assets/routes/south.txt"} } };
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if (!manifest) throw new InvalidDataException("Cannot create map archive.");
    string cargo=work+"/coast.bytes";
    File.Copy(Path.Combine(output,"coast"),cargo);
    AssetDatabase.ImportAsset(cargo,ImportAssetOptions.ForceSynchronousImport);
    trial.cargo=AssetDatabase.LoadAssetAtPath<TextAsset>(cargo);
    if (!trial.cargo||trial.cargo.bytes.Length==0) throw new InvalidDataException("Archive unavailable.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/ItineraryTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_ITINERARY_PLAYER" },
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
    if(Directory.Exists(output))Directory.Delete(output,true);
    if(AssetDatabase.IsValidFolder(work)&&!AssetDatabase.DeleteAsset(work))throw new IOException("Could not remove trial files.");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
