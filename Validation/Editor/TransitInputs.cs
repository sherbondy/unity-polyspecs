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
var source="Assets/Transit-"+Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/Transit-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(output);
AssetDatabase.CreateFolder("Assets",Path.GetFileName(source));
try{
    var map=ScriptableObject.CreateInstance<DepotMap>();
    var a=new Adult{rate=1.5f,ticket=21};
    var b=new Child{discount=4,ticket=12};
    a.partner=b;b.partner=a;
    map.owner=a;
    map.passengers=new List<PolySpecs.Measurements.Depot.Rider>{a,null,b,a};
    map.reserved=new PolySpecs.Measurements.Depot.Rider[]{null,b};
    map.lines=new[]{"A1","V3","ß","東"};
    map.indicators=new byte[]{0,255,19,126,128};
    map.symbol='Ω';
    map.cell=new Vector3Int(7,-2,13);
    map.signal=new Color32(16,128,255,90);
    map.zone=new BoundsInt(1,2,-3,5,6,10);
    map.label=new RectInt(-4,12,256,128);
    map.image=new Rect(-.5f,1.5f,12.5f,15);
    map.conversion=Matrix4x4.TRS(new Vector3(1,-2,3),Quaternion.Euler(0,90,0),new Vector3(2,3,4));
    map.travel=AnimationCurve.EaseInOut(0,5,4,12);
    map.travel.postWrapMode=WrapMode.PingPong;
    var tint=new Gradient();
    tint.SetKeys(new[]{new GradientColorKey(Color.red,0),new GradientColorKey(Color.blue,1)},
        new[]{new GradientAlphaKey(.1f,0),new GradientAlphaKey(1,1)});
    map.tint=tint;
    var asset=source+"/DepotMap.asset";
    AssetDatabase.CreateAsset(map,asset);AssetDatabase.SaveAssets();
    var plan=new[]{new AssetBundleBuild{assetBundleName="transit",assetNames=new[]{asset},addressableNames=new[]{"assets/transit/route.asset"}}};
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if(!manifest)throw new InvalidDataException("Could not build transit content.");
    var rows=manifest.GetAllAssetBundles().Select(k=>new {name=k,all=manifest.GetAllDependencies(k),
        direct=manifest.GetDirectDependencies(k),bytes=new FileInfo(Path.Combine(output,k)).Length}).ToArray();
    File.WriteAllText("Builds/transit-inputs.txt",output);
    return new{dir=output,rows};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
