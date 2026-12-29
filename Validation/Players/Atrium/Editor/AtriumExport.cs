using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Atrium/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Atrium project.");
var lastPath = last.path;
const string source = "Assets/AtriumClient.unity";
const string client="Atrium";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
var originalPipeline=GraphicsSettings.defaultRenderPipeline;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<AtriumTrial>();
    if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
        throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
    const string root = "Assets/AtriumProfile";
    const string profile = root + "/Forward.asset";
    if (!AssetDatabase.IsValidFolder(root))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "AtriumProfile")))
            throw new InvalidOperationException("Cannot create the renderer folder.");
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        renderer.renderingMode = RenderingMode.Forward;
        AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
        var clustered = ScriptableObject.CreateInstance<UniversalRendererData>();
        clustered.renderingMode = RenderingMode.ForwardPlus;
        AssetDatabase.CreateAsset(clustered, root + "/Clustered.asset");
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        pipeline.msaaSampleCount = 1;
        pipeline.supportsHDR = false;
        pipeline.maxAdditionalLightsCount = 2;
        pipeline.renderScale = 1f;
        using (var fields = new SerializedObject(pipeline))
        {
            var list = fields.FindProperty("m_RendererDataList");
            list.arraySize = 2;
            list.GetArrayElementAtIndex(1).objectReferenceValue = clustered;
            fields.FindProperty("m_SupportsLightLayers").boolValue = true;
            fields.FindProperty("m_SupportsLightCookies").boolValue = true;
            fields.ApplyModifiedPropertiesWithoutUndo();
        }
        AssetDatabase.CreateAsset(pipeline, profile);
        var shader = Shader.Find("Universal Render Pipeline/Lit");
        if (!shader) throw new InvalidOperationException("Install URP.");
        var material = new Material(shader);
        material.SetColor("_BaseColor", new Color(.92f,.85f,.7f,1f));
        material.SetFloat("_Smoothness", .43f);
        AssetDatabase.CreateAsset(material, root + "/Pearl.mat");
        AssetDatabase.SaveAssets();
    }
    var selected = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
    if (!selected) throw new InvalidOperationException("No URP asset.");
    GraphicsSettings.defaultRenderPipeline = selected;
    AssetDatabase.SaveAssets();
    camera.backgroundColor = new Color(.015f,.015f,.03f,1);
    camera.clearFlags = CameraClearFlags.SolidColor;
    trial.view = camera.GetUniversalAdditionalCameraData();
    var materialAsset = AssetDatabase.LoadAssetAtPath<Material>(root + "/Pearl.mat");
    for (int i = 0; i < 3; i++)
    {
        var globe = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        globe.name = "Globe " + i;
        globe.transform.position = new Vector3((i - 1) * 3.4f, 0, 0);
        globe.transform.localScale = new Vector3(3,3,3);
        UnityEngine.Object.DestroyImmediate(globe.GetComponent<Collider>());
        var surface = globe.GetComponent<MeshRenderer>();
        surface.sharedMaterial = materialAsset;
        trial.surface = materialAsset;
        surface.renderingLayerMask = (uint)(i + 1);
    }
    trial.lamps = new Light[9];
    for (int i = 0; i < trial.lamps.Length; i++)
    {
        var light = new GameObject("Light " + i).AddComponent<Light>();
        light.type = i < 2 ? LightType.Directional : LightType.Point;
        light.transform.position = new Vector3((i-5)*1.25f, i%2==0?2:-2, -2.6f);
        light.transform.rotation = Quaternion.Euler(28, i==0 ? 20 : -38, 0);
        light.intensity = i < 2 ? .18f + i*.12f : 2f + i*.1f;
        light.color = Color.HSVToRGB(i / 9f,.65f,.9f);
        light.range = 12f;
        light.renderingLayerMask = i < 2 ? 3 : 1 + i % 2;
        trial.lamps[i] = light;
    }
    RenderSettings.sun = trial.lamps[0];
    const string skyPath = root + "/Daylight.asset";
    var sky = AssetDatabase.LoadAssetAtPath<VolumeProfile>(skyPath);
    if (!sky)
    {
        sky=ScriptableObject.CreateInstance<VolumeProfile>();
        AssetDatabase.CreateAsset(sky,skyPath);
        var daylight=sky.Add<AtriumDaylight>(true);
        daylight.name="Daylight";
        daylight.strength.value=1.25f;
        daylight.strength.curvature=.5f;
        daylight.tint.value=new Color(.25f,.75f,.5f,1);
        daylight.Detail.contrast.value=.625f;
        daylight.Detail.lights.value=true;
        AssetDatabase.AddObjectToAsset(daylight,sky);
        EditorUtility.SetDirty(daylight);
        EditorUtility.SetDirty(sky);
        AssetDatabase.SaveAssets();
    }
    trial.sky = new GameObject("Daylight").AddComponent<Volume>();
    trial.sky.sharedProfile=sky;
    trial.sky.gameObject.layer=21;
    trial.sky.isGlobal=true;
    trial.sky.weight=.5f;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/AtriumTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_ATRIUM_PLAYER" },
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
    if (GraphicsSettings.defaultRenderPipeline != originalPipeline) { GraphicsSettings.defaultRenderPipeline = originalPipeline; AssetDatabase.SaveAssets(); }
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
