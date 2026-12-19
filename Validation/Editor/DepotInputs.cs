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
var source="Assets/Depot-"+Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/Depot-"+Guid.NewGuid().ToString("N"));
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
        if(!PrefabUtility.SaveAsPrefabAsset(root,model))throw new InvalidOperationException("Station");
    }finally{EditorSceneManager.ClosePreviewScene(preview);}
    var stop=ScriptableObject.CreateInstance<DepotStation>();
    stop.model=AssetDatabase.LoadAssetAtPath<GameObject>(model);
    stop.offset=new Vector3(-3,1,.25f);
    stop.rotation=Quaternion.Euler(0,90,0);
    stop.zone=new Bounds(new Vector3(-1,2,3),new Vector3(6,8,10));
    stop.platforms=new[]{"Bay A","Bay B"};stop.accessible=true;stop.fareScale=1.5f;
    var station=source+"/Terminal.asset";
    AssetDatabase.CreateAsset(stop,station);
    string first=source+"/Outward.asset",second=source+"/Return.asset";
    var a=ScriptableObject.CreateInstance<DepotRoute>();
    var b=ScriptableObject.CreateInstance<DepotRoute>();
    AssetDatabase.CreateAsset(a,first);AssetDatabase.CreateAsset(b,second);
    a.next=b;b.next=a;a.terminal=b.terminal=stop;
    a.Destination="Quai Île";b.Destination="中央";
    a.service=Service.Express;b.service=Service.Night;
    a.lineId=9007199254740993L;b.lineId=-9007199254740995L;
    a.fares=new[]{4,12,16};b.fares=new[]{5,15};
    a.stops.Add(new Stop{station="Mooring",cell=new Vector2Int(-1,3),seconds=2.5f,tint=new Color(1,.5f,.25f,1)});
    a.stops.Add(new Stop{station="Signal",cell=new Vector2Int(2,5),seconds=6.75f,tint=new Color(.5f,.25f,1,1)});
    b.stops.Add(a.stops[0]);
    EditorUtility.SetDirty(a);EditorUtility.SetDirty(b);
    AssetDatabase.SaveAssets();
    AssetBundleBuild Set(string name,params string[] paths)=>new AssetBundleBuild{
        assetBundleName=name,assetNames=paths,
        addressableNames=paths.Select(x=>"assets/transit/"+Path.GetFileName(x).ToLowerInvariant()).ToArray()
    };
    var plan=new[]{Set("art",art,shape),Set("station",model,station),Set("routes",first,second)};
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if(!manifest)throw new InvalidDataException("Could not build depot content.");
    var rows=manifest.GetAllAssetBundles().Select(k=>new {name=k,all=manifest.GetAllDependencies(k),
        direct=manifest.GetDirectDependencies(k),bytes=new FileInfo(Path.Combine(output,k)).Length}).ToArray();
    File.WriteAllText("Builds/depot-inputs.txt",output);
    return new{dir=output,rows};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
