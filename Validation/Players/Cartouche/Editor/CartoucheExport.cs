using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Cartouche/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Cartouche project.");
var lastPath = last.path;
const string source = "Assets/CartoucheClient.unity";
const string client="Cartouche";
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
    var trial = new GameObject("Client").AddComponent<CartoucheTrial>();
    const string panelAsset = "Assets/CartouchePanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.scale = 1f;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(128, 80, 24, RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,"Assets/CartoucheSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;
    trial.surface = panel.targetTexture;
    const string tilesPath = "Assets/CartoucheTiles.asset";
    var tiles = AssetDatabase.LoadAssetAtPath<Texture2D>(tilesPath);
    if (!tiles)
    {
        if (File.Exists(tilesPath)) throw new InvalidOperationException("Tile path in use");
        tiles = new Texture2D(8, 8, TextureFormat.RGBA32, false);
        for (int y = 0; y < 8; y++)
            for (int x = 0; x < 8; x++)
                tiles.SetPixel(x, y, x < 4 ? (y < 4 ? Color.red : Color.blue) :
                    (y < 4 ? Color.yellow : Color.green));
        tiles.Apply();
        AssetDatabase.CreateAsset(tiles, tilesPath);
    }
    trial.tiles = tiles;
    trial.badges = new UnityEngine.UIElements.VectorImage[trial.sections.Length];
    for (int i = 0; i < trial.badges.Length; i++)
    {
        string path = "Assets/CartoucheBadge" + i + ".asset";
        var image = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.VectorImage>(path);
        if (!image)
        {
            if (File.Exists(path)) throw new InvalidOperationException("Badge path in use");
            image = ScriptableObject.CreateInstance<UnityEngine.UIElements.VectorImage>();
            using (var painter = new UnityEngine.UIElements.Painter2D())
            {
                CartoucheTrial.Draw(painter, i, tiles);
                if (!painter.SaveToVectorImage(image)) throw new InvalidOperationException("Save failed");
            }
            AssetDatabase.CreateAsset(image, path);
            var atlas = new SerializedObject(image).FindProperty("atlas").objectReferenceValue as Texture2D;
            if (atlas && !AssetDatabase.Contains(atlas))
            {
                atlas.name = "Paint" + i;
                AssetDatabase.AddObjectToAsset(atlas, image);
                EditorUtility.SetDirty(image);
            }
        }
        trial.badges[i] = image;
    }
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/CartoucheTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CARTOUCHE_PLAYER" },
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
