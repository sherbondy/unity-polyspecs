using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Hearth/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Hearth project.");
var lastPath = last.path;
const string source = "Assets/HearthClient.unity";
const string client="Hearth";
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
    var trial = new GameObject("Client").AddComponent<HearthTrial>();
    var floor = GameObject.CreatePrimitive(PrimitiveType.Quad);
    floor.name = "Screen";
    floor.transform.localScale = new Vector3(12, 9, 1);
    UnityEngine.Object.DestroyImmediate(floor.GetComponent<Collider>());
    trial.lamp = new GameObject("Shutter").AddComponent<Light>();
    var lamp = trial.lamp;
    lamp.transform.position = new Vector3(0, 0, -6);
    lamp.type = LightType.Spot;
    lamp.spotAngle = 65;
    lamp.innerSpotAngle = 32;
    lamp.range = 18;
    lamp.bounceIntensity = .35f;
    lamp.intensity = 4;
    lamp.lightUnit = UnityEngine.Rendering.LightUnit.Candela;
    lamp.luxAtDistance = 2.75f;
    lamp.enableSpotReflector = false;
    lamp.renderMode = LightRenderMode.ForcePixel;
    lamp.areaSize = new Vector2(1.75f, 3.25f);
    lamp.shapeRadius = .25f;
    lamp.cookieSize2D = new Vector2(4, 5);
    lamp.shadows = LightShadows.Soft;
    lamp.shadowStrength = .75f;
    lamp.shadowBias = .018f;
    lamp.shadowNormalBias = .15f;
    lamp.cullingMask = (1 << 10) | 1;
    lamp.renderingLayerMask = 7;
    lamp.lightShadowCasterMode = LightShadowCasterMode.NonLightmappedOnly;
    lamp.forceVisible = true;
    lamp.useViewFrustumForShadowCasterCull = false;
    lamp.boundingSphereOverride = new Vector4(2, 1, -3, 10);
    lamp.useBoundingSphereOverride = true;
    lamp.shadowMatrixOverride = Matrix4x4.Translate(new Vector3(1,2,3));
    lamp.useShadowMatrixOverride = true;
    lamp.layerShadowCullDistances = new float[32];
    var mask = new Texture2D(16, 16, TextureFormat.RGBA32, false);
    mask.name = "Stained glass";
    mask.wrapMode = TextureWrapMode.Clamp;
    for (int j = 0; j < mask.height; j++)
        for (int i = 0; i < mask.width; i++)
            mask.SetPixel(i, j, new Color(i / 15f, j / 15f, .9f, i == 7 || j == 8 ? .1f : .9f));
    mask.Apply();
    const string cookiePath = "Assets/HearthMask.asset";
    AssetDatabase.CreateAsset(mask, cookiePath);
    AssetDatabase.SaveAssets();
    trial.mask = mask;
    lamp.cookie = mask;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/HearthTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_HEARTH_PLAYER" },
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
