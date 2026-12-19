using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/SampleLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
    AssetBundle.GetAllLoadedAssetBundles().Any())
    throw new InvalidOperationException("Use an idle SampleLab with no AssetBundles loaded.");
const string folder="Builds/ArchiveReadback";
var lines=File.ReadAllLines("Assets/StreamingAssets/ArchiveCheck/index.txt");
var rows=new List<object>();
foreach(var input in new[]{"raw","chunk","full"}){
    var stamp=lines.Single(line=>line.StartsWith(input+" ",StringComparison.Ordinal)).Split(' ');
    var crc=uint.Parse(stamp[2]);
    foreach(int mode in new[]{0,2}){
        var filename=input+"-"+mode;
        var path=Path.GetFullPath(Path.Combine(folder,filename));
        string hash;
        using(var file=File.OpenRead(path))
        using(var sha=System.Security.Cryptography.SHA256.Create())
            hash=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
        var bundle=AssetBundle.LoadFromFile(path,crc);
        if(!bundle)throw new Exception("Cannot read "+filename);
        try{
            var ledger=bundle.LoadAsset<TextAsset>("ledger.bytes");
            var note=bundle.LoadAsset<TextAsset>("readme");
            var mesh=bundle.LoadAsset<Mesh>("Sail");
            var icon=bundle.LoadAsset<Sprite>("swatch");
            var texture=bundle.LoadAsset<Texture2D>("swatch");
            var prefab=bundle.LoadAsset<GameObject>("Lantern");
            if(!ledger||!note||!mesh||!icon||!texture||!prefab)throw new Exception("Missing contents in "+filename);
            var data=ledger.bytes;
            if(data.Length!=262273)throw new Exception("Ledger length");
            for(int i=0;i<data.Length;i++)
                if(data[i]!=(byte)(i*31+(i>>8)))throw new Exception("Incorrect byte at "+i);
            if(note.text!="Night route\nFour stations. ⛵"||icon.texture!=texture||texture.mipmapCount!=5||
                mesh.vertexCount!=4||prefab.GetComponent<MeshFilter>().sharedMesh!=mesh||
                prefab.transform.childCount!=1||prefab.transform.GetChild(0).gameObject.activeSelf||
                prefab.GetComponent<BoxCollider>().size!=new Vector3(2,3,1))
                throw new Exception("Content mismatch in "+filename);
            rows.Add(new{filename,hash,crc,bytes=new FileInfo(path).Length,objects=bundle.LoadAllAssets().Length,
                checkedBytes=data.Length,mips=texture.mipmapCount,vertices=mesh.vertexCount,child=prefab.transform.GetChild(0).name});
        }finally{bundle.Unload(true);}
    }
}
var report=new{unity=Application.unityVersion,rows};
File.WriteAllText("Builds/archive-readback.json",Newtonsoft.Json.JsonConvert.SerializeObject(report));
return report;
