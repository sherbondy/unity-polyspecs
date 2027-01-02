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
    !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Trichrome project.");
var lastPath = last.path;
const string source = "Assets/TrichromeClient.unity";
const string client="Trichrome";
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
    var trial = new GameObject("Client").AddComponent<TrichromeTrial>();
    if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
        throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
    const string root = "Assets/TrichromeProfile";
    const string profile = root + "/Forward.asset";
    if (!AssetDatabase.IsValidFolder(root))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "TrichromeProfile")))
            throw new InvalidOperationException("Cannot create the renderer folder.");
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        renderer.renderingMode = RenderingMode.Forward;
        AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
        var feature = ScriptableObject.CreateInstance<MrtRendererFeature>();
        feature.name = "MrtRendererFeature";
        AssetDatabase.AddObjectToAsset(feature, renderer);
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Assets/Trichrome/MrtColor.shader");
        if (!shader || !shader.isSupported) throw new InvalidOperationException("Import the URP shader with the renderer feature.");
        var resolve = new Material(shader);
        AssetDatabase.CreateAsset(resolve, root + "/Resolve.mat");
        feature.mrtMaterial = resolve;
        var dark = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        dark.SetColor("_BaseColor", Color.black);
        AssetDatabase.CreateAsset(dark, root + "/Stripe.mat");
        var desc = new RenderTextureDescriptor(96, 64, UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm, 24);
        AssetDatabase.CreateAsset(new RenderTexture(desc), root + "/View.renderTexture");
        desc.depthBufferBits = 0;
        for (int i = 0; i < 3; i++)
        {
            var target = new RenderTexture(desc);
            AssetDatabase.CreateAsset(target, root + "/Channel" + i + ".renderTexture");
            feature.renderTextures[i] = target;
        }
        EditorUtility.SetDirty(feature);
        renderer.rendererFeatures.Add(feature);
        using (var fields = new SerializedObject(renderer))
        {
            var ids = fields.FindProperty("m_RendererFeatureMap");
            if (ids != null)
            {
                ids.arraySize = 1;
                if (!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(feature, out string guid, out long featureId))
                    throw new InvalidOperationException("Feature identifier");
                ids.GetArrayElementAtIndex(0).longValue = featureId;
                fields.ApplyModifiedPropertiesWithoutUndo();
            }
        }
        EditorUtility.SetDirty(renderer);
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        pipeline.msaaSampleCount = 1;
        pipeline.supportsHDR = false;
        pipeline.renderScale = 1f;
        AssetDatabase.CreateAsset(pipeline, profile);
        AssetDatabase.SaveAssets();
    }
    // The feature samples and copies the camera color. Give it a texture
    // with an actual descriptor, including in an offscreen player.
    var configured = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(root + "/Renderer.asset");
    if (!configured) throw new InvalidOperationException("Missing renderer.");
    if (configured.intermediateTextureMode != IntermediateTextureMode.Always)
    {
        configured.intermediateTextureMode = IntermediateTextureMode.Always;
        EditorUtility.SetDirty(configured);
        AssetDatabase.SaveAssets();
    }
    var selected = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
    if (!selected) throw new InvalidOperationException("No URP asset.");
    GraphicsSettings.defaultRenderPipeline = selected;
    AssetDatabase.SaveAssets();
    camera.backgroundColor = new Color(.015f,.015f,.03f,1);
    camera.clearFlags = CameraClearFlags.SolidColor;
    camera.GetUniversalAdditionalCameraData();
    trial.output = camera;
    camera.targetTexture = AssetDatabase.LoadAssetAtPath<RenderTexture>(root + "/View.renderTexture");
    trial.split = true;
    trial.surfaces = new RenderTexture[3];
    for (int i = 0; i < 3; i++)
        trial.surfaces[i] = AssetDatabase.LoadAssetAtPath<RenderTexture>(root + "/Channel" + i + ".renderTexture");
    if (trial.surfaces.Any(t => !t) || !camera.targetTexture) throw new InvalidOperationException("Missing camera textures.");
    var bar = GameObject.CreatePrimitive(PrimitiveType.Cube);
    UnityEngine.Object.DestroyImmediate(bar.GetComponent<BoxCollider>());
    bar.GetComponent<Renderer>().sharedMaterial = AssetDatabase.LoadAssetAtPath<Material>(root + "/Stripe.mat");
    bar.transform.localScale = new Vector3(.75f, 3f, .25f);
    trial.stripe = bar.transform;
    camera.orthographic = true;
    camera.orthographicSize = 2;
    if (!selected.scriptableRenderer.GetType().Name.Contains("UniversalRenderer"))
        throw new InvalidOperationException("Unexpected renderer");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/TrichromeTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_TRICHROME_PLAYER" },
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
