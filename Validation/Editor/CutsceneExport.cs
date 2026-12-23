using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Playables;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Cutscene/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use an idle private Cutscene project.");
var previous = last.path;
const string trial = "Assets/CutsceneTrial.unity";
var dir = Path.GetFullPath("Builds/Cutscene-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(trial)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
var saved = false;
try
{
    var scene = EditorSceneManager.OpenScene("Assets/GameplaySequenceDemo/Scenes/GameplaySequence.unity", OpenSceneMode.Single);
    var originals = scene.GetRootGameObjects().SelectMany(g =>
        g.GetComponentsInChildren<Transform>(true)).ToArray();
    Transform Unique(string key)
    {
        var hits = originals.Where(t => t.name == key).ToArray();
        if (hits.Length != 1)
            throw new InvalidOperationException($"Expected one {key} in the demo. Found {hits.Length}.");
        return hits[0];
    }
    var trialObserver = new GameObject("Observer").AddComponent<CutsceneTrial>();
    trialObserver.movie = Unique("Timeline").GetComponent<PlayableDirector>();
    trialObserver.nested = Unique("CanSubTimeline").GetComponent<PlayableDirector>();
    var names = new[] {
        "Player", "Character2", "Main Camera", "Follow Camera", "Table", "StaticCan",
        "CanSubTimeline", "Can", "ElectricalSparks", "SandSwirlsEffect", "GoopSprayEffect", "Ground"
    };
    trialObserver.targets = names.Select(Unique).ToArray();
    var player = trialObserver.targets[0];
    trialObserver.jogging = player.GetComponents<AudioSource>().Single(source => !source.clip && source.volume == 1f);
    if (!trialObserver.movie.playableAsset || !trialObserver.movie.playOnAwake ||
        !trialObserver.nested.playableAsset || names.Length != CutsceneTrial.Targets || !trialObserver.jogging)
        throw new InvalidOperationException("Expected the original directors, receivers and actor.");
    saved = EditorSceneManager.SaveScene(scene, trial);
    if (!saved) throw new InvalidOperationException("Cannot create temporary scene.");
    var data = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests.cutscene",
        extension = Path.GetFullPath("Inputs/CutsceneTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 16f / 9f
    });
    if (!data.accepted || !data.signatureVerified)
        return new { dir, data.Failed, first = data.issues.Where(i => i.severity == "error").Take(8).ToArray() };
    File.WriteAllLines(Path.Combine(dir, "targets.txt"), names);
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { trial }, locationPathName = dir + "/Cutscene.app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CUTSCENE_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-cutscene.txt", dir);
    return new { dir, data.methods, data.packageBytes, data.accepted, data.signatureVerified, data.objects, data.triangles, data.textures,
        issues = data.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(previous)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(previous);
    if (saved && !AssetDatabase.DeleteAsset(trial)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
