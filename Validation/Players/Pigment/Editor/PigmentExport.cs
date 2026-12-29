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
    !Application.dataPath.EndsWith("/.work/Unity67/Pigment/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Pigment project.");
var lastPath = last.path;
const string source = "Assets/PigmentClient.unity";
const string client="Pigment";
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
    var trial = new GameObject("Client").AddComponent<PigmentTrial>();
    if (GraphicsSettings.defaultRenderPipeline || QualitySettings.renderPipeline)
        throw new InvalidOperationException("Use an isolated built-in fixture for this test.");
    const string root = "Assets/PigmentProfile";
    const string profile = root + "/Forward.asset";
    if (!AssetDatabase.IsValidFolder(root))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "PigmentProfile")))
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
        pipeline.supportsCameraOpaqueTexture = true;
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
        var panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(256,96,24,RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,root + "/Sheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, root + "/Panel.asset");
    }
    var selected = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
    if (!selected) throw new InvalidOperationException("No URP asset.");
    GraphicsSettings.defaultRenderPipeline = selected;
    AssetDatabase.SaveAssets();
    var settings = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(root + "/Panel.asset");
    trial.canvas = settings.targetTexture;
    trial.document = new GameObject("Material board").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.document.panelSettings = settings;
    Material Source(string name)
    {
        var m = AssetDatabase.LoadAssetAtPath<Material>("Assets/Pigment/UITKShaders/Examples/"+name+".mat");
        if (!m || !m.shader) throw new InvalidOperationException("Import the original shader example "+name);
        return m;
    }
    trial.button = Source("Buttons/Simple Button");
    trial.gauge = Source("Indicators/Aqua Meter");
    trial.tab = Source("Tab Button");
    const string examples="Assets/Pigment/UITKShaders/Examples";
    trial.examples=Directory.GetFiles(examples,"*.shadergraph",SearchOption.AllDirectories)
        .OrderBy(f=>f,StringComparer.Ordinal).Select(f=>{
            string graph=f.Replace('\\','/');
            var material=AssetDatabase.LoadAssetAtPath<Material>(Path.ChangeExtension(graph,".mat"));
            if(!material || !material.shader || AssetDatabase.GetAssetPath(material.shader)!=graph)
                throw new InvalidOperationException("Check the original material for "+graph);
            return material;
        }).ToArray();
    if(trial.examples.Length!=22)throw new InvalidOperationException("Expecting 22 UI Toolkit Shader Graphs.");
    var wall=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(root+"/Wall.asset");
    if(!wall){
        wall=ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        wall.scaleMode=UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        wall.clearColor=false;
        AssetDatabase.CreateAsset(wall,root+"/Wall.asset");
    }
    trial.wall=new GameObject("Shader previews").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.wall.panelSettings=wall;
    camera.clearFlags=CameraClearFlags.SolidColor;
    camera.backgroundColor=new Color(.07f,.13f,.24f);
    camera.orthographic=true;
    camera.orthographicSize=3;
    var ink=AssetDatabase.LoadAssetAtPath<Material>(root+"/Ink.mat");
    if(!ink){
        ink=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        ink.color=new Color(.96f,.71f,.21f);
        AssetDatabase.CreateAsset(ink,root+"/Ink.mat");
    }
    var marker=GameObject.CreatePrimitive(PrimitiveType.Cube);
    marker.name="Opaque camera test";
    marker.transform.rotation=Quaternion.Euler(12,18,35);
    marker.transform.localScale=new Vector3(7,.5f,.5f);
    marker.GetComponent<Renderer>().sharedMaterial=ink;
    UnityEngine.Object.DestroyImmediate(marker.GetComponent<Collider>());
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/PigmentTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_PIGMENT_PLAYER" },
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
