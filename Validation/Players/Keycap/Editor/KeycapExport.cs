using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.EventSystems;
using UnityEngine.UIElements;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Keycap/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Keycap project required.");
var lastPath=last.path;
const string source="Assets/KeycapClient.unity";
const string client="Keycap";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
const string panelPath="Assets/KeycapSettings.asset";
if(File.Exists(panelPath))throw new InvalidOperationException("Unused panel path required.");
bool created=false;
bool saved=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<KeycapTrial>();
    cam.orthographic=false;
    cam.transform.SetPositionAndRotation(new Vector3(0,0,-1),Quaternion.identity);
    var events=new GameObject("Event System").AddComponent<EventSystem>();
    var module=events.gameObject.AddComponent<XRUIInputModule>();
    module.enableXRInput=true;
    module.enableMouseInput=module.enableTouchInput=module.enableGamepadInput=module.enableJoystickInput=false;
    module.enableBuiltinActionsAsFallback=false;
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var routing=game.routing=room.gameObject.AddComponent<PanelInputConfiguration>();
    routing.panelInputRedirection=PanelInputConfiguration.PanelInputRedirection.Never;
    routing.processWorldSpaceInput=true;
    routing.maxInteractionDistance=4f;
    routing.interactionLayers=1;
    game.manager=room.gameObject.AddComponent<XRUIToolkitManager>();
    var pen=new GameObject("Pen");
    pen.transform.position=Vector3.forward*.72f;
    var tip=game.tip=pen.AddComponent<XRPokeInteractor>();
    tip.attachTransform=pen.transform;
    tip.interactionManager=room;
    tip.handedness=InteractorHandedness.Right;
    tip.enableUIInteraction=true;
    tip.requirePokeFilter=true;
    tip.pokeHoverRadius=.1f;
    tip.pokeInteractionOffset=.012f;
    tip.pokeDepth=.14f;
    tip.physicsLayerMask=1;
    tip.physicsTriggerInteraction=QueryTriggerInteraction.Collide;

    var settings=ScriptableObject.CreateInstance<PanelSettings>();
    settings.renderMode=PanelRenderMode.WorldSpace;
    using(var so=new SerializedObject(settings)){
        so.FindProperty("m_PixelsPerUnit").floatValue=1000;
        so.FindProperty("m_ColliderUpdateMode").intValue=2;
        so.FindProperty("m_ColliderIsTrigger").boolValue=false;
        so.ApplyModifiedPropertiesWithoutUndo();
    }
    AssetDatabase.CreateAsset(settings,panelPath);
    created=true;
    var host=new GameObject("Keypad");
    host.SetActive(false);
    host.transform.position=Vector3.forward;
    var panel=game.panel=host.AddComponent<UIDocument>();
    panel.panelSettings=settings;
    using(var doc=new SerializedObject(panel)){
        doc.FindProperty("m_WorldSpaceSizeMode").intValue=1;
        doc.FindProperty("m_WorldSpaceWidth").floatValue=400;
        doc.FindProperty("m_WorldSpaceHeight").floatValue=200;
        doc.FindProperty("m_Pivot").intValue=0;
        doc.ApplyModifiedPropertiesWithoutUndo();
    }
    game.pad=host.AddComponent<XRSimpleInteractable>();
    game.pad.interactionManager=room;
    game.filter=host.AddComponent<XRPokeFilter>();
    game.filter.pokeInteractable=game.pad;
    // The automatic document collider is created at the first layout.
    game.filter.enabled=false;
    host.SetActive(true);
    var wall=new GameObject("Foreground").AddComponent<BoxCollider>();
    wall.transform.position=Vector3.forward*.45f;
    wall.size=new Vector3(.35f,.2f,.02f);
    wall.enabled=false;
    game.blocker=wall;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.keycap",extension=Path.GetFullPath("Inputs/KeycapTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_KEYCAP_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-keycap.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(created&&!AssetDatabase.DeleteAsset(panelPath))throw new InvalidOperationException("Remove settings");
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
