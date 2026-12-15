using System;
using System.Linq;
using System.Collections.Generic;
using System.IO;
using PICO.SpatialDemo;
using PolySpecs;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using TMPro;

var active=SceneManager.GetActiveScene();
var file="Assets/ControlsRoom/SpatialUI.unity";
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" ||
    !File.Exists(file) || Application.isPlaying || active.isDirty ||
    string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use an isolated SampleLab project with a saved scene.");
var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var roots=scene.GetRootGameObjects();
    var nodes=roots.SelectMany(go=>go.GetComponentsInChildren<Transform>(true)).Select(x=>x.gameObject).ToArray();
    var ui=nodes.Select(go=>go.GetComponent<PICO.SpatialDemo.UIManager>()).Single(x=>x);
    if(nodes.Length!=64||ui.geometryList.Length!=3||ui.selectElement.optionList.Length!=3 ||
        nodes.Count(n=>n.GetComponent<ISpatialPointer>()!=null)!=8)
        throw new Exception("Unexpected spatial UI hierarchy");
    var corners=nodes.Where(n=>n.name.StartsWith("anchor",StringComparison.Ordinal)).ToArray();
    if(corners.Length!=8 || nodes.Any(n=>PrefabUtility.GetPrefabInstanceStatus(n)==PrefabInstanceStatus.MissingAsset) ||
        corners.Any(n=>!n.TryGetComponent<MeshFilter>(out var filter)||!filter.sharedMesh||
            filter.sharedMesh.vertexCount!=57||AssetDatabase.GetAssetPath(filter.sharedMesh)!="Assets/ControlsRoom/anchor.fbx"))
        throw new Exception("Stage the pinned area model and its metadata before importing Spatial UI.");
    var missing=nodes.Sum(n=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(n));
    if(missing!=18)throw new Exception("Unexpected component count "+missing);
    foreach(var node in nodes)
        if(PrefabUtility.IsOutermostPrefabInstanceRoot(node))
            PrefabUtility.UnpackPrefabInstance(node,PrefabUnpackMode.Completely,InteractionMode.AutomatedAction);
    int removed=0;
    foreach(var node in nodes)
        removed+=GameObjectUtility.RemoveMonoBehavioursWithMissingScript(node);
    if(removed!=missing)throw new Exception("Unexpected editor or platform script");
    // The primitive prefabs include two platform-specific components each.
    // Use the built-in mesh, renderer, rigidbody and collider in a lab-only copy.
    string folder="Assets/SpatialRoomPrepared";
    if(!AssetDatabase.IsValidFolder(folder))AssetDatabase.CreateFolder("Assets","SpatialRoomPrepared");
    for(int i=0;i<ui.geometryList.Length;i++)
    {
        var original=ui.geometryList[i];
        var path=AssetDatabase.GetAssetPath(original);
        if(path!="Assets/ControlsRoom/"+original.name+".prefab")
            throw new Exception("Unexpected geometry source");
        var obj=PrefabUtility.LoadPrefabContents(path);
        try
        {
            if(GameObjectUtility.RemoveMonoBehavioursWithMissingScript(obj)!=2 ||
               !obj.TryGetComponent<Rigidbody>(out var _) || !obj.TryGetComponent<Collider>(out var _) ||
               !obj.TryGetComponent<MeshFilter>(out var shape)||!shape.sharedMesh)
                throw new Exception("Unexpected primitive");
            var target=folder+"/"+original.name+".prefab";
            if(File.Exists(target)&&!AssetDatabase.LoadAssetAtPath<GameObject>(target).GetComponent<Rigidbody>())
                throw new Exception("Unexpected destination");
            ui.geometryList[i]=PrefabUtility.SaveAsPrefabAsset(obj,target);
        }
        finally{PrefabUtility.UnloadPrefabContents(obj);}
    }
    var camera=new GameObject("SPECS camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position=new Vector3(0,5,-19);
    camera.fieldOfView=42;
    camera.farClipPlane=60;
    var volume=camera.gameObject.AddComponent<PolyVolume>();
    volume.centimetersPerUnit=4.5f;
    volume.alignCamera=true;
    camera.gameObject.AddComponent<PolySpecs.XR.PolyHands>().worldQueries=true;
    Physics.SyncTransforms();
    var installer=camera.gameObject.AddComponent<SpatialRoomPlacement>();
    installer.room=roots.Single(go=>go.name=="SpatialCamera").transform;
    installer.height=installer.room.position.y-nodes.Single(go=>go.name=="Ground").GetComponent<Collider>().bounds.max.y;
    if (!EditorSceneManager.SaveScene(scene,folder+"/SpatialUI.unity",true))
        throw new Exception("Could not save prepared test scene");
    var dir=Path.GetFullPath("Builds/Spatial-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions {
        packageId="dev.polyspecs.tests.room", includeAudio=false,
        extension=Path.GetFullPath("Inputs/SpatialTrace.js")
    };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified||report.issues.Count>0||report.textures!=1)
        return new {dir,report.Failed,report.textures,issues=report.issues.Take(16).ToArray()};
    File.WriteAllText("Builds/latest-spatial.txt",dir);
    return new {dir,report.accepted,report.packageBytes,report.methods,report.objects,report.issues,removed};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
