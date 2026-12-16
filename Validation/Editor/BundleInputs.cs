using System;
using System.Linq;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/SampleLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use an idle SampleLab.");
var target=EditorUserBuildSettings.activeBuildTarget;
var temp=Path.GetFullPath("Builds/BundleLab-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(temp);
var source="Assets/GeneratedBundleInputs-"+Guid.NewGuid().ToString("N");
AssetDatabase.CreateFolder("Assets",Path.GetFileName(source));
var records=new List<string>();
try{
    var f=source+"/Ledger.bytes";
    byte[] data=new byte[262273];
    for(int i=0;i<data.Length;i++)data[i]=(byte)(i*31+(i>>8));
    File.WriteAllBytes(f,data);
    var readme=source+"/Readme.txt";
    File.WriteAllText(readme,"Night route\nFour stations. ⛵");
    AssetDatabase.ImportAsset(f,ImportAssetOptions.ForceSynchronousImport);
    AssetDatabase.ImportAsset(readme,ImportAssetOptions.ForceSynchronousImport);
    var texture=new Texture2D(16,8,TextureFormat.RGBA32,true){name="Swatch",wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Point};
    texture.SetPixels32(Enumerable.Range(0,128).Select(i=>new Color32((byte)i,(byte)(255-i),(byte)(i*3),255)).ToArray());
    texture.Apply();
    var ink=source+"/Swatch.asset";
    AssetDatabase.CreateAsset(texture,ink);
    var sprite=Sprite.Create(texture,new Rect(2,1,8,6),new Vector2(.25f,.5f),32,0,SpriteMeshType.FullRect);
    sprite.name="Pin";
    AssetDatabase.AddObjectToAsset(sprite,texture);
    var mesh=new Mesh{name="Sail"};
    mesh.vertices=new[]{Vector3.zero,Vector3.right*2,new Vector3(.25f,1.5f,.125f),new Vector3(-.25f,.25f,0)};
    mesh.uv=new[]{Vector2.zero,Vector2.right,Vector2.one,Vector2.up};
    mesh.triangles=new[]{0,1,2,0,2,3};
    mesh.RecalculateNormals();
    var shape=source+"/Sail.asset";
    AssetDatabase.CreateAsset(mesh,shape);
    var model=source+"/Lantern.prefab";
    var preview=EditorSceneManager.NewPreviewScene();
    try{
        var go=new GameObject("Lantern");
        SceneManager.MoveGameObjectToScene(go,preview);
        go.transform.localPosition=new Vector3(1.25f,-2,.5f);
        go.AddComponent<MeshFilter>().sharedMesh=mesh;
        go.AddComponent<BoxCollider>().size=new Vector3(2,3,1);
        var child=new GameObject("Tip");
        SceneManager.MoveGameObjectToScene(child,preview);
        child.transform.SetParent(go.transform,false);
        child.transform.localPosition=new Vector3(-.5f,2,1);
        child.SetActive(false);
        if(!PrefabUtility.SaveAsPrefabAsset(go,model))throw new Exception("Missing prefab");
    }finally{EditorSceneManager.ClosePreviewScene(preview);}
    AssetDatabase.SaveAssets();
    var names=new[]{f,readme,ink,shape,model};
    var paths=names.Select(x=>"assets/route/"+Path.GetFileName(x).ToLowerInvariant()).ToArray();
    var build=new AssetBundleBuild{assetBundleName="journey",assetNames=names,addressableNames=paths};
    foreach(var pair in new[]{
        ("raw",BuildAssetBundleOptions.UncompressedAssetBundle),
        ("chunk",BuildAssetBundleOptions.ChunkBasedCompression),
        ("full",BuildAssetBundleOptions.None),
        ("lean",BuildAssetBundleOptions.DisableWriteTypeTree|BuildAssetBundleOptions.ChunkBasedCompression)}){
        var dest=Path.Combine(temp,pair.Item1);
        Directory.CreateDirectory(dest);
        var flags=pair.Item2|BuildAssetBundleOptions.ForceRebuildAssetBundle|BuildAssetBundleOptions.StrictMode;
        var manifest=BuildPipeline.BuildAssetBundles(dest,new[]{build},flags,target);
        var file=Path.Combine(dest,build.assetBundleName);
        if(!manifest||!BuildPipeline.GetCRCForAssetBundle(file,out var crc))throw new Exception("Bundle build failed");
        var hash=manifest.GetAssetBundleHash(build.assetBundleName);
        records.Add(string.Join(" ",pair.Item1,new FileInfo(file).Length,crc,hash.ToString()));
    }
    File.WriteAllLines(Path.Combine(temp,"index.txt"),records);
    File.WriteAllText("Builds/bundle-lab.txt",temp);
    return new{temp,records};
}finally{
    if(AssetDatabase.IsValidFolder(source))AssetDatabase.DeleteAsset(source);
}
