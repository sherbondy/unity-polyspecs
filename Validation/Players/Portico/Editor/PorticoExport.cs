using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Portico/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Portico project.");
var lastPath = last.path;
const string source = "Assets/PorticoClient.unity";
const string client="Portico";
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
    var trial = new GameObject("Client").AddComponent<PorticoTrial>();
    var mesh = new Mesh { name = "Folded card" };
    mesh.vertices = new[] {
        new Vector3(-1, -1), new Vector3(-1, 1),
        new Vector3(1, 1), new Vector3(1, -1),
        new Vector3(0, 0, -.25f)
    };
    mesh.triangles = new[] { 0,1,4, 1,2,4, 2,3,4, 3,0,4, 0,1,2, 0,2,3, 0,1,3 };
    mesh.RecalculateNormals();
    mesh.lodCount = 3;
    mesh.SetLods(new[] {
        new MeshLodRange { indexStart = 0, indexCount = 12 },
        new MeshLodRange { indexStart = 12, indexCount = 6 },
        new MeshLodRange { indexStart = 18, indexCount = 3 }
    }, 0);
    mesh.lodSelectionCurve = new Mesh.LodSelectionCurve { lodSlope = 1.25f, lodBias = 5 };
    var root = new GameObject("Gallery");
    trial.near = Place("North", -1.6f);
    trial.far = Place("South", 1.6f);
    trial.leaf = Place("Marker", 0);
    trial.near.forceMeshLod = 1;
    trial.far.forceRenderingOff = true;
    trial.far.meshLodSelectionBias = .5f;
    trial.far.rendererPriority = 4;
    trial.far.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
    trial.far.staticShadowCaster = true;
    trial.far.lightProbeProxyVolumeOverride = trial.near.gameObject;
    trial.group = root.AddComponent<LODGroup>();
    trial.group.SetLODs(new[] {
        new LOD(.15f, new Renderer[] { trial.near, trial.far }),
        new LOD(.04f, new Renderer[] { trial.far })
    });
    trial.group.RecalculateBounds();
    trial.group.globalIlluminationLOD = 1;
    trial.far.SetShaderUserValue(4105U);

    MeshRenderer Place(string name, float x)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
        go.name = name;
        go.transform.SetParent(root.transform, false);
        go.transform.localPosition = new Vector3(x, 0, 0);
        UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        go.GetComponent<MeshFilter>().sharedMesh = mesh;
        return go.GetComponent<MeshRenderer>();
    }
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/PorticoTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_PORTICO_PLAYER" },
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
