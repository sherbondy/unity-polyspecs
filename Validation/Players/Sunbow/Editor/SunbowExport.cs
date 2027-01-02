using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Attachment;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Casters;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Sunbow/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Sunbow project.");
var lastPath = last.path;
const string source = "Assets/SunbowClient.unity";
const string client="Sunbow";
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
    var trial = new GameObject("Client").AddComponent<SunbowTrial>();
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    camera.transform.SetParent(floor.transform,false);
    var origin=root.AddComponent<Unity.XR.CoreUtils.XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=camera;
    origin.CameraYOffset=0;
    var room=new GameObject("Room").AddComponent<XRInteractionManager>();

    XRSimpleInteractable Pad(string title,float x)
    {
        var box=new GameObject(title).AddComponent<BoxCollider>();
        box.transform.position=new Vector3(x,0f,1.5f);
        box.size=Vector3.one*0.36f;
        var item=box.gameObject.AddComponent<XRSimpleInteractable>();
        item.interactionManager=room;
        return item;
    }
    trial.pad=Pad("Pad",-0.7f);
    trial.key=Pad("Key",0.7f);
    var pen=trial.left=new GameObject("Left beam").AddComponent<XRRayInteractor>();
    pen.transform.position=new Vector3(-0.7f,0,0);
    pen.interactionManager=room;
    pen.referenceFrame=room.transform;
    pen.rayOriginTransform=pen.transform;
    var grip=new GameObject("Left grip").transform;
    grip.SetParent(pen.transform,false);
    pen.attachTransform=grip;
    trial.offset=new GameObject("Origin offset").transform;
    trial.offset.SetParent(pen.transform,false);
    trial.offset.localPosition=new Vector3(0,0.07f,0);
    pen.handedness=InteractorHandedness.Left;
    pen.enableUIInteraction=false;
    pen.blendVisualLinePoints=false;
    pen.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
    pen.maxRaycastDistance=5;
    pen.raycastMask=1;
    pen.raycastTriggerInteraction=QueryTriggerInteraction.Ignore;
    pen.raycastSnapVolumeInteraction=XRRayInteractor.QuerySnapVolumeInteraction.Ignore;
    pen.hitClosestOnly=true;

    var hand=new GameObject("Right beam");
    hand.transform.position=new Vector3(0.7f,0,0);
    var follow=new GameObject("Right grip").transform;
    follow.SetParent(hand.transform,false);
    var controller=hand.AddComponent<InteractionAttachController>();
    controller.transformToFollow=follow;
    controller.useDistanceBasedVelocityScaling=false;
    controller.useMomentum=false;
    controller.smoothOffset=false;
    controller.motionStabilizationMode=MotionStabilizationMode.Never;
    var sphere=hand.AddComponent<SphereInteractionCaster>();
    sphere.castOrigin=follow;
    sphere.enableStabilization=false;
    sphere.physicsLayerMask=1;
    sphere.castRadius=.055f;
    var line=hand.AddComponent<CurveInteractionCaster>();
    line.castOrigin=hand.transform;
    line.enableStabilization=false;
    line.raycastMask=1;
    line.castDistance=3;
    var other=trial.right=hand.AddComponent<NearFarInteractor>();
    other.interactionManager=room;
    other.handedness=InteractorHandedness.Right;
    other.enableUIInteraction=false;
    other.interactionAttachController=controller;
    other.nearInteractionCaster=sphere;
    other.farInteractionCaster=line;
    other.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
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
    trial.direct = pen.gameObject.AddComponent<LineRenderer>();
    trial.direct.useWorldSpace = true;
    trial.direct.colorGradient = Ramp(Color.cyan,Color.white);
    trial.pointer = pen.gameObject.AddComponent<XRInteractorLineVisual>();
    trial.pointer.lineWidth = 0.008f;
    trial.pointer.smoothMovement = false;
    trial.pointer.autoAdjustLineLength = false;
    trial.pointer.setLineColorGradient = true;
    trial.pointer.invalidColorGradient = Ramp(Color.red,Color.magenta);
    trial.pointer.validColorGradient = Ramp(Color.green,Color.cyan);
    trial.pointer.blockedColorGradient = Ramp(Color.yellow,Color.blue);
    trial.pointer.reticle = trial.directMarker;
    trial.pointer.stopLineAtFirstRaycastHit = false;
    var parent = new GameObject("Curve");
    parent.transform.SetParent(hand.transform,false);
    trial.bent = parent.AddComponent<LineRenderer>();
    trial.bent.useWorldSpace = true;
    trial.bent.colorGradient = Ramp(Color.red,Color.white);
    var visual = trial.curve = parent.AddComponent<CurveVisualController>();
    visual.lineRenderer = trial.bent;
    visual.curveInteractionDataProvider = other;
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
