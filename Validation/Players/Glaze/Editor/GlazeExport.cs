using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Glaze/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Glaze project.");
var lastPath = last.path;
const string source = "Assets/GlazeClient.unity";
const string client="Glaze";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<GlazeTrial>();
    trial.finish = Place("Standard", -3f);
    trial.ink = Place("Unlit/Color", -1f);
    trial.film = Place("Unlit/Texture", 1f);
    trial.peer = Place("Standard", 3f);
    trial.finish.renderQueue = 2000;
    trial.finish.SetFloat("_Metallic", .41f);
    trial.finish.SetTextureOffset("_MainTex", new Vector2(.125f, .875f));
    trial.ink.color = Color.blue;
    trial.film.renderQueue = 3500;
    trial.peer.EnableKeyword("_NORMALMAP");
    trial.peer.SetOverrideTag("RenderType", "Overlay");

    Material Place(string shaderName, float x)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = shaderName;
        go.transform.position = new Vector3(x, 0, 0);
        UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        var mat = new Material(Shader.Find(shaderName)) { name = shaderName + " finish" };
        go.GetComponent<MeshRenderer>().sharedMaterial = mat;
        return mat;
    }
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/GlazeTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_GLAZE_PLAYER" },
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
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
