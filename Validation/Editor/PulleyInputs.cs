using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode || !Application.dataPath.EndsWith("/.work/SampleLab/Assets") ||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX || Application.isPlaying ||
   SceneManager.sceneCount!=1 || SceneManager.GetActiveScene().isDirty || AssetBundle.GetAllLoadedAssetBundles().Any())
    throw new InvalidOperationException("Use a clean macOS SampleLab.");
var source="Assets/Pulley-"+Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/Pulley-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(output);
AssetDatabase.CreateFolder("Assets",Path.GetFileName(source));
try{
    string solid=source+"/Weight.prefab",flat=source+"/Wheel.prefab";
    string grip=source+"/Grip.physicMaterial",track=source+"/Track.physicsMaterial2D";
    var rubber=new PhysicsMaterial("Grip"){bounciness=.125f,staticFriction=.875f,dynamicFriction=.625f,
        frictionCombine=PhysicsMaterialCombine.Maximum,bounceCombine=PhysicsMaterialCombine.Minimum};
    var belt=new PhysicsMaterial2D("Track"){bounciness=.25f,friction=.375f};
    AssetDatabase.CreateAsset(rubber,grip);
    AssetDatabase.CreateAsset(belt,track);
    var preview=EditorSceneManager.NewPreviewScene();
    try{
        var weight=new GameObject("Weight");
        SceneManager.MoveGameObjectToScene(weight,preview);
        weight.tag="Player";
        weight.layer=8;
        var body=weight.AddComponent<Rigidbody>();
        body.useGravity=false;body.mass=2.5f;body.linearDamping=0;body.angularDamping=.0625f;
        body.constraints=RigidbodyConstraints.FreezeRotation;
        body.collisionDetectionMode=CollisionDetectionMode.Continuous;
        body.includeLayers=8;body.excludeLayers=4;
        var ball=weight.AddComponent<SphereCollider>();
        ball.center=new Vector3(.125f,.25f,0);ball.radius=.1875f;ball.sharedMaterial=rubber;
        ball.providesContacts=true;ball.excludeLayers=2;ball.layerOverridePriority=5;
        var rod=weight.AddComponent<CapsuleCollider>();
        rod.center=new Vector3(0,-.4375f,0);rod.height=1.5f;rod.radius=.125f;
        rod.direction=0;rod.isTrigger=true;rod.sharedMaterial=rubber;
        if(!PrefabUtility.SaveAsPrefabAsset(weight,solid))throw new InvalidOperationException("Weight");
        var wheel=new GameObject("Wheel");
        SceneManager.MoveGameObjectToScene(wheel,preview);
        var plane=wheel.AddComponent<Rigidbody2D>();
        plane.mass=3.5f;plane.gravityScale=0;plane.angularDamping=.1875f;
        plane.constraints=RigidbodyConstraints2D.FreezeRotation;
        plane.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
        plane.sharedMaterial=belt;
        var disk=wheel.AddComponent<CircleCollider2D>();
        disk.radius=.3125f;disk.offset=new Vector2(0,-.25f);disk.density=1.25f;
        disk.includeLayers=128;disk.forceSendLayers=10;disk.callbackLayers=32;
        var bar=wheel.AddComponent<BoxCollider2D>();
        bar.size=new Vector2(.25f,1.75f);bar.offset=new Vector2(.625f,0);
        bar.edgeRadius=.0625f;bar.sharedMaterial=belt;bar.isTrigger=true;
        var rounded=wheel.AddComponent<CapsuleCollider2D>();
        rounded.size=new Vector2(1,.5f);rounded.direction=CapsuleDirection2D.Horizontal;
        rounded.offset=new Vector2(1,1);rounded.enabled=false;
        var polygon=wheel.AddComponent<PolygonCollider2D>();
        polygon.points=new[]{new Vector2(-1,0),new Vector2(-.5f,0),new Vector2(-.75f,.5f)};
        var edge=wheel.AddComponent<EdgeCollider2D>();
        edge.points=new[]{new Vector2(0,2),new Vector2(2,2),new Vector2(2.5f,3)};
        edge.edgeRadius=.125f;edge.useAdjacentStartPoint=true;edge.adjacentStartPoint=new Vector2(-1,1);
        if(!PrefabUtility.SaveAsPrefabAsset(wheel,flat))throw new InvalidOperationException("Wheel");
    }finally{EditorSceneManager.ClosePreviewScene(preview);}
    AssetDatabase.SaveAssets();
    var plan=new[]{new AssetBundleBuild{assetBundleName="pulley",assetNames=new[]{solid,flat,grip,track},
        addressableNames=new[]{"assets/line/weight.prefab","assets/line/wheel.prefab","assets/line/grip.physicMaterial","assets/line/track.physicsMaterial2D"}}};
    var manifest=BuildPipeline.BuildAssetBundles(output,plan,BuildAssetBundleOptions.ChunkBasedCompression|
        BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode,BuildTarget.StandaloneOSX);
    if(!manifest)throw new InvalidDataException("Could not build pulley content.");
    var rows=manifest.GetAllAssetBundles().Select(k=>new {name=k,all=manifest.GetAllDependencies(k),
        direct=manifest.GetDirectDependencies(k),bytes=new FileInfo(Path.Combine(output,k)).Length}).ToArray();
    File.WriteAllText("Builds/pulley-inputs.txt",output);
    return new{dir=output,rows};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
