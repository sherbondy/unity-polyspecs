using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Daybreak/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Daybreak project.");
var lastPath = last.path;
const string source = "Assets/DaybreakClient.unity";
const string client="Daybreak";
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
    var trial = new GameObject("Client").AddComponent<DaybreakTrial>();
    trial.main = camera;
    camera.clearFlags = CameraClearFlags.Skybox;
    Material Sky(string name, Color color)
    {
        var t = new Texture2D(8, 8, TextureFormat.RGBA32, false);
        t.wrapMode = TextureWrapMode.Clamp;
        for(int y=0;y<8;y++)for(int x=0;x<8;x++)t.SetPixel(x,y,color);
        t.Apply();
        AssetDatabase.CreateAsset(t,"Assets/Daybreak"+name+".asset");
        var m = new Material(Shader.Find("Skybox/6 Sided"));
        m.name = name;
        string[] names = {"_FrontTex", "_BackTex", "_LeftTex", "_RightTex", "_UpTex", "_DownTex"};
        foreach(string key in names)m.SetTexture(key,t);
        m.SetFloat("_Exposure",1);
        m.SetFloat("_Rotation",10);
        AssetDatabase.CreateAsset(m,"Assets/Daybreak"+name+".mat");
        return m;
    }
    trial.day = Sky("Day", Color.red);
    trial.night = Sky("Night", Color.blue);
    var eye = new GameObject("Local view").AddComponent<Camera>();
    eye.enabled=false;
    eye.clearFlags=CameraClearFlags.Skybox;
    eye.backgroundColor=Color.green;
    trial.eye=eye;
    trial.local=eye.gameObject.AddComponent<Skybox>();
    trial.local.material=trial.night;
    trial.reflect=new GameObject("Reflection").AddComponent<ReflectionProbe>();
    trial.reflect.mode=UnityEngine.Rendering.ReflectionProbeMode.Custom;
    trial.reflect.exposureValue=1.5f;
    RenderSettings.skybox=trial.day;
    RenderSettings.ambientMode=UnityEngine.Rendering.AmbientMode.Flat;
    RenderSettings.ambientLight=new Color(.18f,.42f,.77f,.8f);
    RenderSettings.ambientIntensity=.8f;
    RenderSettings.reflectionBounces=2;
    RenderSettings.reflectionIntensity=.25f;
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/DaybreakTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 640f / 480f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_DAYBREAK_PLAYER" },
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
