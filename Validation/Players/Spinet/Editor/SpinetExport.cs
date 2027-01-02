using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Spinet/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Spinet project.");
var lastPath = last.path;
const string source = "Assets/SpinetClient.unity";
const string client="Spinet";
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
    var trial = new GameObject("Client").AddComponent<SpinetTrial>();
    camera.transform.position = new Vector3(0,0,-2);
    var room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var pen=new GameObject("Index");
    var tip=trial.tip=pen.AddComponent<XRPokeInteractor>();
    tip.attachTransform=pen.transform;
    tip.interactionManager=room;
    tip.handedness=InteractorHandedness.Left;
    tip.enableUIInteraction=true;
    tip.clickUIOnDown=false;
    tip.requirePokeFilter=true;
    tip.keepSelectedTargetValid=true;
    tip.pokeHoverRadius=.1f;
    tip.pokeInteractionOffset=.012f;
    tip.pokeDepth=.12f;
    // XRI also uses the physics layer mask for canvas sphere casts.
    tip.physicsLayerMask=(1<<0)|(1<<5);
    tip.physicsTriggerInteraction=QueryTriggerInteraction.Ignore;
    pen.transform.position=new Vector3(.7f,0,.7f);

    var node=new GameObject("Plunger");
    node.transform.position=new Vector3(.7f,0,1);
    var box=node.AddComponent<BoxCollider>();
    box.size=new Vector3(.25f,.25f,.06f);
    var pad=trial.pad=node.AddComponent<XRSimpleInteractable>();
    pad.interactionManager=room;
    var filter=trial.filter=node.AddComponent<XRPokeFilter>();
    filter.pokeInteractable=pad;
    filter.pokeCollider=box;

    XRPokeFollowAffordance Follow(GameObject parent,bool rect)
    {
        var anchor=rect ? new GameObject("Plate",typeof(RectTransform)) : new GameObject("Keytop");
        anchor.transform.SetParent(parent.transform,false);
        var motion=parent.AddComponent<XRPokeFollowAffordance>();
        motion.pokeFollowTransform=anchor.transform;
        motion.returnToInitialPosition=true;
        motion.applyIfChildIsTarget=true;
        motion.maxDistance=.032f;
        motion.clampToMaxDistance=!rect;
        motion.smoothingSpeed=15;
        return motion;
    }
    trial.lever=Follow(node,false);
    var events=new GameObject("Events").AddComponent<EventSystem>();
    var uiModule=events.gameObject.AddComponent<XRUIInputModule>();
    uiModule.enableXRInput=true;
    uiModule.enableMouseInput=uiModule.enableTouchInput=uiModule.enableGamepadInput=uiModule.enableJoystickInput=false;
    uiModule.enableBuiltinActionsAsFallback=false;
    uiModule.uiCamera=camera;
    var canvas=new GameObject("Board",typeof(RectTransform)).AddComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=camera;
    ((RectTransform)canvas.transform).sizeDelta=new Vector2(3,3);
    canvas.transform.position=Vector3.forward;
    var caster=trial.caster=canvas.gameObject.AddComponent<TrackedDeviceGraphicRaycaster>();
    caster.checkFor2DOcclusion=caster.checkFor3DOcclusion=false;
    Button Control(string title,float y)
    {
        var image=new GameObject(title,typeof(RectTransform)).AddComponent<Image>();
        image.gameObject.layer=5;
        image.rectTransform.SetParent(canvas.transform,false);
        image.rectTransform.anchoredPosition=new Vector2(-.6f,y);
        image.rectTransform.sizeDelta=new Vector2(1,.5f);
        var control=image.gameObject.AddComponent<Button>();
        control.targetGraphic=image;
        control.transition=Selectable.Transition.None;
        return control;
    }
    trial.key=Control("Key",0);
    trial.face=Follow(trial.key.gameObject,true);
    trial.adjacent=Follow(Control("Adjacent",.75f).gameObject,true);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    // The sample sets the clamped end position in OnValidate on reload.
    // Export the serialized client the player will also load.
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
