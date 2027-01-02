using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactables.Visuals;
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
    (!Application.dataPath.EndsWith("/.work/Unity67/Chromatic/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Chromatic project.");
var lastPath = last.path;
const string source = "Assets/ChromaticClient.unity";
const string client="Chromatic";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false,createdMaterial=false,createdPrefab=false;
const string materialPath="Assets/ChromaticSignal.mat";
const string prefabPath="Assets/AimJewel.prefab";
if (File.Exists(materialPath)||File.Exists(prefabPath)||File.Exists(materialPath+".meta")||File.Exists(prefabPath+".meta"))
    throw new InvalidOperationException("Temporary assets must be new.");
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<ChromaticTrial>();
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

    var pen=trial.beam=new GameObject("Left beam").AddComponent<XRRayInteractor>();
    pen.transform.position=Vector3.zero;
    pen.interactionManager=room;
    pen.referenceFrame=room.transform;
    pen.rayOriginTransform=pen.transform;
    var grip=new GameObject("Left grip").transform;
    grip.SetParent(pen.transform,false);
    pen.attachTransform=grip;
    pen.handedness=InteractorHandedness.Left;
    pen.enableUIInteraction=false;
    pen.blendVisualLinePoints=false;
    pen.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
    pen.maxRaycastDistance=5;
    pen.raycastMask=1;
    pen.raycastTriggerInteraction=QueryTriggerInteraction.Ignore;
    pen.raycastSnapVolumeInteraction=XRRayInteractor.QuerySnapVolumeInteraction.Ignore;
    pen.hitClosestOnly=true;

    var shader=Shader.Find("Standard");
    if (shader==null) throw new InvalidOperationException("Missing Standard shader");
    var mat=new Material(shader);
    mat.name="Signal";
    mat.color=new Color(0.08f,0.12f,0.21f,1);
    mat.EnableKeyword("_EMISSION");
    AssetDatabase.CreateAsset(mat,materialPath);
    createdMaterial=true;
    var jewel=GameObject.CreatePrimitive(PrimitiveType.Sphere);
    jewel.name="AimJewel";
    UnityEngine.Object.DestroyImmediate(jewel.GetComponent<Collider>());
    jewel.GetComponent<Renderer>().sharedMaterial=mat;
    var prefab=PrefabUtility.SaveAsPrefabAsset(jewel,prefabPath,out createdPrefab);
    if(!createdPrefab || prefab==null) throw new InvalidOperationException("Missing marker");
    UnityEngine.Object.DestroyImmediate(jewel);

    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    cube.name="Pad";
    cube.transform.position=new Vector3(0,0,1.5f);
    cube.transform.localScale=Vector3.one*0.36f;
    var badge=GameObject.CreatePrimitive(PrimitiveType.Cube);
    badge.name="Badge";
    UnityEngine.Object.DestroyImmediate(badge.GetComponent<Collider>());
    badge.transform.SetParent(cube.transform,false);
    badge.transform.localPosition=new Vector3(0.36f,0.36f,-0.52f);
    badge.transform.localScale=Vector3.one*0.14f;
    trial.surface=cube.GetComponent<Renderer>();
    trial.badge=badge.GetComponent<Renderer>();
    trial.surface.sharedMaterial=trial.badge.sharedMaterial=mat;
    trial.pad=cube.AddComponent<XRSimpleInteractable>();
    trial.pad.interactionManager=room;
    trial.tint=cube.AddComponent<XRTintInteractableVisual>();
    trial.tint.tintColor=new Color(0.125f,0.75f,0.375f,1);
    trial.tint.tintRenderers.Add(trial.surface);
    trial.tint.tintRenderers.Add(trial.badge);
    var mark=trial.cursor=pen.gameObject.AddComponent<XRInteractorReticleVisual>();
    mark.endpointSmoothingTime=0;
    mark.prefabScalingFactor=0.035f;
    var props=new SerializedObject(mark);
    props.FindProperty("m_ReticlePrefab").objectReferenceValue=prefab;
    props.ApplyModifiedPropertiesWithoutUndo();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/ChromaticTrace.js"), apiUsageFrame = -1,
        gameView = false
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CHROMATIC_PLAYER" },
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
    if(createdPrefab && !AssetDatabase.DeleteAsset(prefabPath)) throw new InvalidOperationException("Could not remove the temporary marker.");
    if(createdMaterial && !AssetDatabase.DeleteAsset(materialPath)) throw new InvalidOperationException("Could not remove the temporary material.");
}
