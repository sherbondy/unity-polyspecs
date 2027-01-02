using System;
using System.IO;
using System.Linq;
using UnityEditor;
using Unity.Localization;
using Unity.Localization.Providers;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Bookplate/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Bookplate project.");
var lastPath = last.path;
const string source = "Assets/BookplateClient.unity";
const string client="Bookplate";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
const string key="com.unity.localization.runtime.settings";
EditorBuildSettings.TryGetConfigObject<Unity.Localization.LocalizationSettings>(key, out var previous);
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<BookplateTrial>();
    const string home="Assets/BookplateProfile";
    if (!AssetDatabase.IsValidFolder(home))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "BookplateProfile")))
            throw new InvalidOperationException("Cannot create Bookplate profile");
        var languages = ScriptableObject.CreateInstance<LocalizationSettings>();
        AssetDatabase.CreateAsset(languages, home + "/Languages.asset");
        var provider = new ReferencedAssetProvider();
        languages.Database.AssetProvider.AddProvider(provider);
        languages.SelectedProvider = provider;
        if(languages.SelectedProvider != provider)
            throw new InvalidOperationException("The selected provider is not registered.");
        languages.StartupSelectors.Clear();
        var shared = ScriptableObject.CreateInstance<SharedTableData>();
        AssetDatabase.CreateAsset(shared, home + "/Routes.asset");
        shared.TableCollectionName = "Routes";
        using (var serialized = new SerializedObject(languages))
        {
            serialized.FindProperty("m_PreferredLoading").intValue = (int)LoadingPreference.Synchronous;
            serialized.ApplyModifiedPropertiesWithoutUndo();
        }
        var map = shared.AddKey("Map", 9007199254740993L);
        shared.AddKey("Names", 9007199254740995L);
        var glyph = shared.AddKey("Glyph", 9007199254740992L);
        Texture2D Picture(string title, int width, Color tint)
        {
            var image = new Texture2D(width, 4, TextureFormat.RGBA32, false) { name = title };
            image.SetPixels(Enumerable.Repeat(tint, width * 4).ToArray());
            image.Apply();
            AssetDatabase.CreateAsset(image, home + "/" + title + ".asset");
            return image;
        }
        foreach (var code in new[] { "en", "fr" })
        {
            var locale = new Locale(code, code == "en" ? "English" : "French");
            if (code == "fr") locale.FallbackCode = "en";
            languages.AddLocale(locale);
            if (code == "en") languages.ProjectLocale = locale;
            var section = ScriptableObject.CreateInstance<ResourceTable>();
            string address = "Routes_" + code;
            AssetDatabase.CreateAsset(section, home + "/" + address + ".asset");
            section.SharedData = shared;
            section.LocaleIdentifier = code;
            var picture = code == "en" ? Picture("North", 8, Color.green) : Picture("South", 16, Color.cyan);
            section.AddEntry(new AssetEntry(map.Id) { DirectAsset = picture });
            var shape = Sprite.Create(picture, new Rect(0, 0, picture.width, picture.height), new Vector2(.5f, .5f), 100f, 0, SpriteMeshType.FullRect);
            shape.name = code == "en" ? "Up" : "Down";
            AssetDatabase.CreateAsset(shape, home + "/" + shape.name + ".asset");
            section.AddEntry(new AssetEntry(glyph.Id) { DirectAsset = shape });
            section.AddStringEntry("Names", code == "en" ? "Pier / Dock" : "Quai / Port", false);
            provider.Add(address, section);
            EditorUtility.SetDirty(section);
        }
        EditorUtility.SetDirty(shared);
        EditorUtility.SetDirty(languages);
        AssetDatabase.SaveAssets();
    }
    var selected = AssetDatabase.LoadAssetAtPath<LocalizationSettings>(home + "/Languages.asset");
    if (!selected || selected.AvailableLocales.Count != 2 || !(selected.SelectedProvider is ReferencedAssetProvider))
        throw new InvalidOperationException("Incomplete language profile");
    EditorBuildSettings.AddConfigObject(key, selected, true);
    trial.north = AssetDatabase.LoadAssetAtPath<Texture2D>(home + "/North.asset");
    trial.south = AssetDatabase.LoadAssetAtPath<Texture2D>(home + "/South.asset");
    trial.up = AssetDatabase.LoadAssetAtPath<Sprite>(home + "/Up.asset");
    trial.down = AssetDatabase.LoadAssetAtPath<Sprite>(home + "/Down.asset");
    trial.captions = new LocalizedStringList { TableReference = "Routes", TableEntryReference = "Names", Separator = " / " };
    trial.mirror = trial.captions;
    const string panelAsset = "Assets/BookplatePanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.scale = 1f;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(480, 320, 24, RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,"Assets/BookplateSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;

    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/BookplateTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_BOOKPLATE_PLAYER" },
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
    if (previous) EditorBuildSettings.AddConfigObject(key, previous, true);
    else EditorBuildSettings.RemoveConfigObject(key);
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
