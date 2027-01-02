using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Raylight/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Raylight project.");
var lastPath = last.path;
const string source = "Assets/RaylightClient.unity";
const string client="Raylight";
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
    var trial = new GameObject("Client").AddComponent<RaylightTrial>();
    GameObject Dot(string name)
    {
        var item = new GameObject(name);
        item.SetActive(false);
        return item;
    }
    Gradient Ramp(Color a,Color b)
    {
        var color = new Gradient();
        color.SetKeys(new[] { new GradientColorKey(a,0), new GradientColorKey(b,1) },
            new[] { new GradientAlphaKey(1,0), new GradientAlphaKey(1,1) });
        return color;
    }
    LineProperties Style(Color a,float width) => new LineProperties {
        adjustWidth=true, startWidth=width, endWidth=width*0.5f, endWidthScaleDistanceFactor=0,
        adjustGradient=true, gradient=Ramp(a,Color.cyan), lineBendRatio=0.4f, smoothlyCurveLine=true,
        reticleEnabled=true, reticleScale=1, reticleColor=a
    };
    trial.directMarker = Dot("Direct end");
    trial.bendMarker = Dot("Curve end");
    trial.special = Dot("Override end");
    trial.direct = trial.gameObject.AddComponent<LineRenderer>();
    trial.direct.useWorldSpace = true;
    trial.direct.colorGradient = Ramp(Color.cyan,Color.white);
    trial.pointer = trial.gameObject.AddComponent<XRInteractorLineVisual>();
    trial.pointer.lineWidth = 0.008f;
    trial.pointer.smoothMovement = false;
    trial.pointer.autoAdjustLineLength = false;
    trial.pointer.setLineColorGradient = true;
    trial.pointer.invalidColorGradient = Ramp(Color.red,Color.magenta);
    trial.pointer.validColorGradient = Ramp(Color.green,Color.cyan);
    trial.pointer.blockedColorGradient = Ramp(Color.yellow,Color.blue);
    trial.pointer.reticle = trial.directMarker;
    trial.pointer.stopLineAtFirstRaycastHit = false;
    var pen = new GameObject("Curve");
    pen.transform.SetParent(trial.transform,false);
    trial.bent = pen.AddComponent<LineRenderer>();
    trial.bent.useWorldSpace = true;
    trial.bent.colorGradient = Ramp(Color.red,Color.white);
    var visual = trial.curve = pen.AddComponent<CurveVisualController>();
    visual.lineRenderer = trial.bent;
    visual.curveInteractionDataProvider = trial;
    visual.overrideLineOrigin = false;
    visual.lineDynamicsMode = LineDynamicsMode.Traditional;
    visual.maxVisualCurveDistance = 3;
    visual.restingVisualLineLength = 3;
    visual.visualPointCount = 8;
    visual.linePropertyAnimationSpeed = 0;
    visual.customizeLinePropertiesForState = true;
    visual.defaultReticle = trial.bendMarker;
    visual.noValidHitProperties = Style(Color.red,0.002f);
    visual.hoverHitProperties = Style(Color.green,0.003f);
    visual.uiHitProperties = Style(Color.cyan,0.004f);
    visual.uiPressHitProperties = Style(Color.white,0.005f);
    visual.selectHitProperties = Style(Color.magenta,0.006f);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    // @RecordClock@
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
