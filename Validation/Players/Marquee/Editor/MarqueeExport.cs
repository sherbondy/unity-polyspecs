using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using Unity.XR.CoreUtils.Collections;
using Unity.XR.CoreUtils;
using UnityEngine.Animations;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Marquee/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Marquee project.");
var lastPath = last.path;
const string source = "Assets/MarqueeClient.unity";
const string client="Marquee";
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
    var trial = new GameObject("Client").AddComponent<MarqueeTrial>();
    const string root = "Assets/MarqueeMarkers";
    if (!AssetDatabase.IsValidFolder(root)) AssetDatabase.CreateFolder("Assets", "MarqueeMarkers");
    XRReferenceImage Pattern(int index, string title, string id)
    {
        const int width = 192;
        int height = index == 0 ? 128 : 192;
        string asset = root + "/" + title + ".png";
        // An asymmetric non-periodic print target. Neither Unity's image
        // library nor the demo's art is redistributed with the validator.
        var raw = new Texture2D(width, height, TextureFormat.RGBA32, false);
        var random = new System.Random(179 + 71 * index);
        for (int y = 0; y < height; y += 8)
            for (int x = 0; x < width; x += 8)
            {
                int k = random.Next(3), n = random.Next(4, 9);
                var ink = index == 0 ? new Color32(209, 98, 36, 255) : new Color32(20, 116, 87, 255);
                for (int j = 0; j < 8; j++)
                    for (int i = 0; i < 8; i++)
                        raw.SetPixel(x+i, y+j, i < n && j < n && (k == 1 || j >= i)
                            ? (k == 0 ? (Color)ink : Color.black) : Color.white);
            }
        raw.Apply();
        File.WriteAllBytes(asset, raw.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(raw);
        AssetDatabase.ImportAsset(asset, ImportAssetOptions.ForceSynchronousImport);
        var importer = (TextureImporter)AssetImporter.GetAtPath(asset);
        importer.textureCompression = TextureImporterCompression.Uncompressed;
        importer.npotScale = TextureImporterNPOTScale.None;
        importer.mipmapEnabled = false;
        importer.isReadable = true;
        importer.SaveAndReimport();
        var texture = AssetDatabase.LoadAssetAtPath<Texture2D>(asset);
        if (!texture || texture.width != width || texture.height != height) throw new InvalidOperationException(title);
        var textureGuid = new UnityEngine.XR.ARSubsystems.SerializableGuid(new Guid(AssetDatabase.AssetPathToGUID(asset)));
        return new XRReferenceImageBuilder().WithGuid(new UnityEngine.XR.ARSubsystems.SerializableGuid(new Guid(id)))
            .WithSize(new Vector2(width / 1024f, height / 1024f)).WithMovingImageType(MovingImageType.Dynamic)
            .WithTextureGuid(textureGuid).WithTexture(index == 0 ? texture : null).WithName(title).Build();
    }

    var originals = new[] {
        Pattern(0, "Copper", "ba5e0e21-dbef-44a7-a040-9a487c25a99a"),
        Pattern(1, "Jade", "ee7f197e-6144-47e0-a0da-9a38aebbef30")
    };
    var lib = XRReferenceImageLibrary.Create(new ReadOnlyStructSpan<XRReferenceImage>(originals), MovingImageType.Dynamic);
    const string path = root + "/Marquee.asset";
    if (!AssetDatabase.LoadAssetAtPath<XRReferenceImageLibrary>(path)) AssetDatabase.CreateAsset(lib, path);
    else
    {
        var existing = AssetDatabase.LoadAssetAtPath<XRReferenceImageLibrary>(path);
        EditorUtility.CopySerialized(lib, existing);
        UnityEngine.Object.DestroyImmediate(lib);
        lib = existing;
        EditorUtility.SetDirty(lib);
    }
    AssetDatabase.SaveAssets();

    GameObject Display(string title, PrimitiveType shape)
    {
        var holder = new GameObject(title);
        var model = GameObject.CreatePrimitive(shape);
        UnityEngine.Object.DestroyImmediate(model.GetComponent<Collider>());
        model.transform.SetParent(holder.transform, false);
        model.transform.localScale = Vector3.one / 20;
        model.transform.localPosition = Vector3.up / 20;
        model.AddComponent<AimConstraint>();
        holder.AddComponent<NumberManager>().numberObject = model;
        var savedModel = PrefabUtility.SaveAsPrefabAsset(holder, root + "/" + title + ".prefab");
        UnityEngine.Object.DestroyImmediate(holder);
        if (!savedModel) throw new InvalidOperationException(title);
        return savedModel;
    }

    var origin = new GameObject("XR Origin").AddComponent<XROrigin>();
    var offset = new GameObject("Floor");
    offset.transform.SetParent(origin.transform, false);
    camera.transform.SetParent(offset.transform, false);
    camera.transform.localPosition = Vector3.zero;
    camera.gameObject.AddComponent<UnityEngine.InputSystem.XR.TrackedPoseDriver>();
    origin.CameraFloorOffsetObject = offset;
    origin.CameraYOffset = 0f;
    origin.Camera = camera;
    var manager = origin.gameObject.AddComponent<ARTrackedImageManager>();
    var settings = new SerializedObject(manager);
    settings.FindProperty("m_SerializedLibrary").objectReferenceValue = lib;
    settings.FindProperty("m_MaxNumberOfMovingImages").intValue = 1;
    settings.ApplyModifiedPropertiesWithoutUndo();
    var demo = new GameObject("Image Tracking").AddComponent<ImageTrackingObjectManager>();
    demo.ImageManager = manager;
    demo.ImageLibrary = lib;
    demo.onePrefab = Display("One", PrimitiveType.Cube);
    demo.twoPrefab = Display("Two", PrimitiveType.Sphere);
    trial.game = demo;
    trial.library = lib;
    trial.manager = manager;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/MarqueeTrace.js"), apiUsageFrame = -1,
        gameView = false, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_MARQUEE_PLAYER" },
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
