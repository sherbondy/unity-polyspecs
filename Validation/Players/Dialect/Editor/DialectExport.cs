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
    (!Application.dataPath.EndsWith("/.work/Unity67/Dialect/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/GlazeTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Dialect project.");
var lastPath = last.path;
const string source = "Assets/DialectClient.unity";
const string client="Dialect";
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
    var trial = new GameObject("Client").AddComponent<DialectTrial>();
    const string home="Assets/DialectProfile";
    if (!AssetDatabase.IsValidFolder(home))
    {
        if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", "DialectProfile")))
            throw new InvalidOperationException("Cannot create Dialect profile");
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
        var first = shared.AddKey("Travel", 9007199254740993L);
        var second = shared.AddKey("Go", 9007199254740992L);
        shared.Metadata.AddMetadata(new VariantSelectorMetadata(new DialectSelector { choice = "wide" }));
        first.Metadata.AddMetadata(new DialectNote { hint = "map" });
        var preference = new DialectSelector { choice = "narrow" };
        first.Metadata.AddMetadata(new VariantSelectorMetadata(preference));
        second.Metadata.AddMetadata(new VariantSelectorMetadata(preference));
        foreach(var code in new[] { "en", "fr" })
        {
            var locale = new Locale(code, code == "en" ? "English" : "French");
            languages.AddLocale(locale);
            if(code == "en") languages.ProjectLocale = locale;
            var section=ScriptableObject.CreateInstance<ResourceTable>();
            string address="Routes_"+code;
            AssetDatabase.CreateAsset(section,home+"/"+address+".asset");
            section.SharedData = shared;
            section.LocaleIdentifier = code;
            section.Metadata.AddMetadata(new DialectNote { hint = code });
            section.AddStringEntry("Travel", code == "en" ? "Station" : "Gare", false);
            section.AddStringVariant("Travel", "narrow", "Bus");
            section.AddStringVariant("Travel", "wide", code == "en" ? "Bus station" : "Gare routiere");
            section.GetEntry(first.Id).Metadata.AddMetadata(new DialectNote { hint = "departure" });
            section.AddStringEntry("Go","Go",false);
            provider.Add(address,section);
            EditorUtility.SetDirty(section);
        }
        EditorUtility.SetDirty(shared);
        EditorUtility.SetDirty(languages);
        AssetDatabase.SaveAssets();
    }
    var selected=AssetDatabase.LoadAssetAtPath<LocalizationSettings>(home+"/Languages.asset");
    if (!selected || selected.AvailableLocales.Count != 2 || !(selected.SelectedProvider is ReferencedAssetProvider))
        throw new InvalidOperationException("Incomplete language profile");
    EditorBuildSettings.AddConfigObject(key,selected,true);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/DialectTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_DIALECT_PLAYER" },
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
