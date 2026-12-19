using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Measurements.Depot;
using UnityEditor.Events;
using UnityEngine.Events;

if(!Application.isBatchMode || !Application.dataPath.EndsWith("/.work/SampleLab/Assets") ||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX || Application.isPlaying ||
   SceneManager.sceneCount!=1 || SceneManager.GetActiveScene().isDirty || AssetBundle.GetAllLoadedAssetBundles().Any())
    throw new InvalidOperationException("Use a clean macOS SampleLab.");
var source="Assets/Crane-"+Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/Crane-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(output);
AssetDatabase.CreateFolder("Assets",Path.GetFileName(source));
try{
    string model=source+"/Lever.prefab";
    var preview=EditorSceneManager.NewPreviewScene();
    try{
        var root=new GameObject("Lever");
        SceneManager.MoveGameObjectToScene(root,preview);
        var lever=root.AddComponent<CraneSwitch>();
        var bulb=new GameObject("Light");
        SceneManager.MoveGameObjectToScene(bulb,preview);
        bulb.transform.SetParent(root.transform,false);
        lever.lamp=bulb;
        lever.pass=unchecked((int)0x81008003);
        lever.stamp=new Hash128(0x31234567u,0x89abcdefu,0x21432543u,0x98765432u);
        lever.levels=new[]{AnimationCurve.Linear(0,0,2,4),AnimationCurve.Linear(0,4,1,2),AnimationCurve.EaseInOut(1,2,3,6)};
        lever.levels[0].preWrapMode=WrapMode.Loop;lever.levels[0].postWrapMode=WrapMode.Once;
        lever.levels[1].preWrapMode=WrapMode.Default;lever.levels[1].postWrapMode=WrapMode.PingPong;
        lever.key=new Keyframe(2,.25f,-.375f,.75f,.125f,.25f){weightedMode=WeightedMode.Both};
        lever.color=new GradientColorKey(new Color(.125f,.5f,.625f,1),.25f);
        lever.opacity=new GradientAlphaKey(.375f,.75f);
        UnityEventTools.AddVoidPersistentListener(lever.engage,lever.Step);
        UnityEventTools.AddIntPersistentListener(lever.engage,lever.Receive,13);
        UnityEventTools.AddFloatPersistentListener(lever.engage,lever.Receive,.75f);
        UnityEventTools.AddStringPersistentListener(lever.engage,lever.Route,"load");
        UnityEventTools.AddObjectPersistentListener<GameObject>(lever.engage,lever.Route,bulb);
        UnityEventTools.AddBoolPersistentListener(lever.engage,lever.Accept,true);
        UnityEventTools.AddBoolPersistentListener(lever.engage,bulb.SetActive,false);
        UnityEventTools.AddVoidPersistentListener(lever.engage,lever.Step);
        lever.engage.SetPersistentListenerState(7,UnityEventCallState.Off);
        UnityEventTools.AddPersistentListener<int>(lever.dial,lever.Receive);
        UnityEventTools.AddPersistentListener<int,string>(lever.ticket,lever.Mark);
        if(!PrefabUtility.SaveAsPrefabAsset(root,model))throw new InvalidOperationException("Lever");
    }finally{EditorSceneManager.ClosePreviewScene(preview);}
    AssetDatabase.SaveAssets();
    var plan=new[]{new AssetBundleBuild{assetBundleName="crane",assetNames=new[]{model},
        addressableNames=new[]{"assets/line/lever.prefab"}}};
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if(!manifest)throw new InvalidDataException("Could not build crane content.");
    var rows=manifest.GetAllAssetBundles().Select(k=>new {name=k,all=manifest.GetAllDependencies(k),
        direct=manifest.GetDirectDependencies(k),bytes=new FileInfo(Path.Combine(output,k)).Length}).ToArray();
    File.WriteAllText("Builds/crane-inputs.txt",output);
    return new{dir=output,rows};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
