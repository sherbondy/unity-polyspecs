using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.InputSystem;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARFoundation.Samples;
using Unity.XR.CoreUtils;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    !Directory.Exists("Assets/AR-Checks/Original")||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean, saved private AR test project.");
var root=Path.GetFullPath("Builds/Surfaces-"+Guid.NewGuid().ToString("N"));
var temp=AssetDatabase.CreateFolder("Assets/AR-Checks","Placement-"+Guid.NewGuid().ToString("N"));
var folder=AssetDatabase.GUIDToAssetPath(temp);
var rows=new List<object>();
try{
    foreach(var kind in new[]{"single","multiple","anchors","events","cycle"}){
        var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        SceneManager.SetActiveScene(test);
        try{
            var origin=new GameObject("XR Origin");
            var rig=origin.AddComponent<XROrigin>();
            var eye=new GameObject("Main Camera").AddComponent<Camera>();
            eye.tag="MainCamera";
            var floor=new GameObject("Camera Offset");
            floor.transform.SetParent(origin.transform,false);
            eye.transform.SetParent(floor.transform,false);
            var pose=eye.gameObject.AddComponent<UnityEngine.InputSystem.XR.TrackedPoseDriver>();
            pose.positionInput=new InputActionProperty(new InputAction("Position",InputActionType.Value,"<XRHMD>/centerEyePosition"));
            pose.rotationInput=new InputActionProperty(new InputAction("Rotation",InputActionType.Value,"<XRHMD>/centerEyeRotation"));
            pose.trackingStateInput=new InputActionProperty(new InputAction("Tracking",InputActionType.Value,"<XRHMD>/trackingState"));
            eye.clearFlags=CameraClearFlags.SolidColor;
            eye.backgroundColor=Color.clear;
            eye.nearClipPlane=.03f;
            rig.Camera=eye;
            rig.CameraFloorOffsetObject=floor;
            rig.CameraYOffset=0;
            var session=new GameObject("Session").AddComponent<ARSession>();
            var planes=origin.AddComponent<ARPlaneManager>();
            origin.AddComponent<ARRaycastManager>();
            var anchors=origin.AddComponent<ARAnchorManager>();
            var block=GameObject.CreatePrimitive(PrimitiveType.Cube);
            block.name="Placement";
            block.transform.localScale=Vector3.one*.08f;
            var prefab=PrefabUtility.SaveAsPrefabAsset(block,folder+"/Tile-"+kind+".prefab");
            UnityEngine.Object.DestroyImmediate(block);
            if(kind=="cycle"){
                anchors.anchorPrefab=prefab;
                var probe=origin.AddComponent<AnchorCycle>();
                probe.session=session;
                probe.planes=planes;
                probe.manager=anchors;
            }else if(kind=="single")origin.AddComponent<PlaceOnPlane>().placedPrefab=prefab;
            else if(kind=="multiple")origin.AddComponent<PlaceMultipleObjectsOnPlane>().placedPrefab=prefab;
            else{
                var hit=ScriptableObject.CreateInstance<ARRaycastHitEventAsset>();
                AssetDatabase.CreateAsset(hit,folder+"/Triggered-"+kind+".asset");
                const string inputs="Assets/AR-Checks/Original/";
                var refs=AssetDatabase.LoadAssetAtPath<InputActionReferences>(inputs+"Input Action References.asset");
                if(!refs||refs.screenTap.action==null||refs.leftHandRotation.action==null)
                    throw new Exception("Missing input action");
                var manager=origin.AddComponent<UnityEngine.XR.Interaction.Toolkit.Inputs.InputActionManager>();
                manager.actionAssets=new List<InputActionAsset>{
                    AssetDatabase.LoadAssetAtPath<InputActionAsset>(inputs+"AR Foundation Input Actions.inputactions"),
                    AssetDatabase.LoadAssetAtPath<InputActionAsset>(inputs+"XRI Default Input Actions.inputactions")
                };
                void Link(Component c,string name,UnityEngine.Object value){
                    var fields=new SerializedObject(c);
                    var field=fields.FindProperty(name);
                    if(field==null)throw new InvalidDataException(c.GetType().Name+"."+name);
                    field.objectReferenceValue=value;
                    fields.ApplyModifiedPropertiesWithoutUndo();
                }
                var raw=origin.AddComponent<RaycastEventController>();
                Link(raw,"m_XROrigin",rig);
                Link(raw,"m_RaycastManager",origin.GetComponent<ARRaycastManager>());
                Link(raw,"m_InputActionReferences",refs);
                raw.raycastHitEventAsset=hit;
                if(kind=="anchors"){
                    var add=origin.AddComponent<ARPlaceAnchor>();
                    add.anchorManager=anchors;
                    anchors.anchorPrefab=prefab;
                    Link(add,"m_RaycastHitEvent",hit);
                }else{
                    var place=origin.AddComponent<ARPlaceObject>();
                    place.prefabToPlace=prefab;
                    Link(place,"m_RaycastHitEvent",hit);
                }
            }
            if(kind=="single"){
                var observer=origin.AddComponent<SurfaceReadback>();
                observer.planes=planes;
                observer.origin=rig;
                observer.rays=origin.GetComponent<ARRaycastManager>();
            }
            if(kind!="cycle"){
                var tracker=new GameObject("Detected plane");
                tracker.AddComponent<MeshFilter>();
                var material=AssetDatabase.GetBuiltinExtraResource<Material>("Default-Material.mat");
                tracker.AddComponent<MeshRenderer>().sharedMaterial=material;
                tracker.AddComponent<ARPlane>();
                tracker.AddComponent<ARPlaneMeshVisualizer>();
                tracker.AddComponent<PlaneTrackingModeVisualizer>();
                tracker.AddComponent<ARFeatheredPlaneMeshVisualizer>();
                planes.planePrefab=PrefabUtility.SaveAsPrefabAsset(tracker,folder+"/Surface-"+kind+".prefab");
                UnityEngine.Object.DestroyImmediate(tracker);
                origin.AddComponent<PlaneDetectionController>();
                origin.AddComponent<DisableVerticalPlanes>();
                var logger=origin.AddComponent<AnchorAddRemoveLogger>();
                var settings=new SerializedObject(logger);
                settings.FindProperty("m_Manager").objectReferenceValue=anchors;
                settings.ApplyModifiedPropertiesWithoutUndo();
            }
            var options=new BuildOptions{
                packageId=kind=="cycle"?"dev.polyspecs.validation.anchorcycle":"dev.polyspecs.test.placement",
                recordFrameIntervals=true,
                extension=Path.GetFullPath(kind=="cycle"?"Inputs/AnchorCycleTrace.js":"Inputs/ARTableTrace.js")
            };
            var analysis=LensBuild.Analyze(options);
            if(analysis.Failed){
                rows.Add(new{kind,analysis=analysis.ToJson()});
                continue;
            }
            var result=LensBuild.Build(Path.Combine(root,kind),options);
            rows.Add(new{kind,result.packageBytes,result.methods,issues=result.issues.Select(x=>x.code+" "+x.message).ToArray()});
        }finally{
            SceneManager.SetActiveScene(previous);
            EditorSceneManager.CloseScene(test,true);
        }
    }
}finally{
    if(folder.StartsWith("Assets/AR-Checks/Placement-",StringComparison.Ordinal)&&
        AssetDatabase.AssetPathToGUID(folder)==temp)AssetDatabase.DeleteAsset(folder);
}
File.WriteAllText("Builds/latest-world.txt",root);
return new{folder=Path.GetFileName(root),rows};
