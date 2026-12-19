using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Measurements.Depot;

if(!Application.isBatchMode || !Application.dataPath.EndsWith("/.work/SampleLab/Assets") ||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX || Application.isPlaying ||
   SceneManager.sceneCount!=1 || SceneManager.GetActiveScene().isDirty || AssetBundle.GetAllLoadedAssetBundles().Any())
    throw new InvalidOperationException("Use a clean macOS SampleLab.");
var source="Assets/Gantry-"+Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/Gantry-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(output);
AssetDatabase.CreateFolder("Assets",Path.GetFileName(source));
try{
    string art=source+"/Signal.asset",shape=source+"/Platform.asset",model=source+"/Station.prefab";
    var image=new Texture2D(256,128,TextureFormat.RGBA32,true){name="Signal",filterMode=FilterMode.Point};
    image.SetPixels32(Enumerable.Range(0,256*128).Select(i=>new Color32((byte)i,(byte)(i>>8),(byte)(i*3),255)).ToArray());
    image.Apply();
    AssetDatabase.CreateAsset(image,art);
    var pin=Sprite.Create(image,new Rect(8,8,48,32),new Vector2(.25f,.5f),32,0,SpriteMeshType.FullRect);
    pin.name="Marker";AssetDatabase.AddObjectToAsset(pin,image);
    var mesh=new Mesh{name="Platform"};
    mesh.vertices=new[]{new Vector3(-1,0,0),new Vector3(1,0,0),new Vector3(0,1,0)};
    mesh.uv=new[]{Vector2.zero,Vector2.right,Vector2.up};
    mesh.triangles=new[]{0,1,2};
    mesh.RecalculateNormals();
    AssetDatabase.CreateAsset(mesh,shape);
    var preview=EditorSceneManager.NewPreviewScene();
    try{
        var root=new GameObject("Station");
        SceneManager.MoveGameObjectToScene(root,preview);
        root.AddComponent<MeshFilter>().sharedMesh=mesh;
        root.AddComponent<BoxCollider>().size=new Vector3(2,1,.75f);
        var sign=new GameObject("Sign");
        SceneManager.MoveGameObjectToScene(sign,preview);
        sign.transform.SetParent(root.transform,false);
        sign.transform.localPosition=new Vector3(0,.875f,.125f);
        var label=sign.AddComponent<SpriteRenderer>();
        label.sprite=pin;label.flipX=true;label.color=new Color(.125f,.5f,.75f,1);
        label.sortingOrder=7;
        var a=root.AddComponent<GantryRelay>();
        var b=sign.AddComponent<GantryRelay>();
        a.peer=b;b.peer=a;
        a.marker=b.marker=sign.transform;
        a.door=b.door=root.GetComponent<BoxCollider>();
        a.sign=b.sign=label;
        a.Capacity=7;b.Capacity=3;
        a.path=b.path=new[]{a,b,a};
        if(!PrefabUtility.SaveAsPrefabAsset(root,model))throw new InvalidOperationException("Station");
    }finally{EditorSceneManager.ClosePreviewScene(preview);}
    var pref=AssetDatabase.LoadAssetAtPath<GameObject>(model);
    var info=ScriptableObject.CreateInstance<GantryHub>();
    info.first=pref.GetComponent<GantryRelay>();
    info.dock=pref.transform.GetChild(0);
    info.model=pref;
    info.second=info.dock.GetComponent<GantryRelay>();
    var asset=source+"/Port.asset";
    AssetDatabase.CreateAsset(info,asset);
    AssetDatabase.SaveAssets();
    var plan=new[]{new AssetBundleBuild{assetBundleName="gantry",assetNames=new[]{asset,model},
        addressableNames=new[]{"assets/transit/port.asset","assets/transit/station.prefab"}}};
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if(!manifest)throw new InvalidDataException("Could not build gantry content.");
    var rows=manifest.GetAllAssetBundles().Select(k=>new {name=k,all=manifest.GetAllDependencies(k),
        direct=manifest.GetDirectDependencies(k),bytes=new FileInfo(Path.Combine(output,k)).Length}).ToArray();
    File.WriteAllText("Builds/gantry-inputs.txt",output);
    return new{dir=output,rows};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
