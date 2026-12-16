using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/grid-"+Guid.NewGuid().ToString("N"));
string created=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.grid",includeAudio=false};
    var root=AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets","TemporaryGrid"+Guid.NewGuid().ToString("N")));
    if(string.IsNullOrEmpty(root))throw new Exception("Unable to create temporary grid test folder");
    created=root;
    AssetDatabase.CreateFolder(root,"Resources");
    var resources=root+"/Resources";
    AssetDatabase.CreateFolder(resources,"PolySpecsGridProbe");
    AssetDatabase.CreateFolder(resources,"PolySpecsNestedProbe");
    void Save(string path,bool script){
        var go=new GameObject(Path.GetFileName(path));
        if(script)go.AddComponent<ResourceProbe>();
        if(!PrefabUtility.SaveAsPrefabAsset(go,resources+"/"+path+".prefab"))throw new Exception("Unable to save test prefab");
        UnityEngine.Object.DestroyImmediate(go);
    }
    Save("PolySpecsNestedProbe/Leaf",false);
    Save("PolySpecsGridProbe/Other",false);
    Save("PolySpecsGridProbe/Marker",true);
    var probe=new GameObject("Coordinates").AddComponent<GridValueProbe>();
    probe.start=new Vector3Int(-3,2,4);probe.offset=new Vector2Int(-2,1);
    probe.clip=new Rect(2,3,18,32);probe.cells=new RectInt(-4,0,5,3);
    probe.bounds=new Bounds(Vector3.one,new Vector3(2,3,5));
    probe.volume=new BoundsInt(-2,-1,0,6,3,2);
    probe.surfaceNormal=Vector3.up;
    probe.surfacePoint=new Vector3(0,1.5f,0);
    probe.local=Matrix4x4.TRS(Vector3.forward,Quaternion.Euler(0,0,-30),Vector3.one*2);
    probe.tint=new Vector4(.6f,1,.5f,.125f);
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    typeof(GridValueProbe).GetMethod("Start",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(probe,null);
    var nested=probe.marker.GetComponent<ResourceProbe>();
    typeof(ResourceProbe).GetMethod("Awake",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(nested,null);
    var result=new{probe.total,probe.checksum,probe.twod,probe.records,probe.inside,probe.copied,probe.crossing,probe.distinct,
        probe.distance,probe.determinant,probe.projected,leaf=nested.nested.name,marker=probe.marker.name,
        cell=new[]{probe.cell.x,probe.cell.y,probe.cell.z},rounded=new[]{probe.rounded.x,probe.rounded.y,probe.rounded.z},
        world=new[]{probe.world.x,probe.world.y,probe.world.z},back=new[]{probe.back.x,probe.back.y,probe.back.z},
        scaled=new[]{probe.scaled.x,probe.scaled.y,probe.scaled.z},nearest=new[]{probe.nearest.x,probe.nearest.y,probe.nearest.z},
        clipCenter=new[]{probe.clipCenter.x,probe.clipCenter.y}};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-grid.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(created!=null&&created.StartsWith("Assets/TemporaryGrid",StringComparison.Ordinal))AssetDatabase.DeleteAsset(created);
}
