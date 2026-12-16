using System;
using System.IO;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;
using Object=UnityEngine.Object;

public sealed class BundleTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[4096];
    public bool complete,requireEmbeddedTypes;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float x){samples[count++]=x;}
    void Point(Vector3 v){Take(v.x);Take(v.y);Take(v.z);}
    void Inspect(AssetBundle b){
        Need(b&&b.name=="journey"&&!b.isStreamedSceneAssetBundle,"header");
        Need(AssetBundle.GetAllLoadedAssetBundles().Contains(b),"loaded list");
        var names=b.GetAllAssetNames();
        Need(names.Length==5&&names[0]=="assets/route/lantern.prefab"&&b.GetAllScenePaths().Length==0,"inventory");
        foreach(var n in names){
            Need(b.Contains(n)&&b.Contains(Path.GetFileName(n)),"path "+n);
            Take(n.Length);
        }
        Need(!b.Contains("assets/route/swatch")&&b.Contains("Swatch")&&b.Contains("ASSETS\\ROUTE\\SWATCH.ASSET"),"aliases");
        var all=b.LoadAllAssets();
        Need(all.Length==6&&b.LoadAllAssets(typeof(TextAsset)).Length==2&&b.LoadAllAssets<Sprite>().Length==1,"typed contents");
        foreach(var item in all)Take(item.name.Length);
        var ledger=b.LoadAsset<TextAsset>("ledger.bytes");
        Need(ledger&&ledger.bytes.Length==262273&&ledger==b.LoadAsset("ledger"),"large binary");
        var data=ledger.bytes;
        for(int i=0;i<data.Length;i+=7919)Take(data[i]);
        Take(data[data.Length-1]);
        var text=(TextAsset)b.LoadAsset("readme",typeof(TextAsset));
        Need(text.text=="Night route\nFour stations. ⛵"&&text==b.LoadAsset("readme.txt"),"text");
        Need(!b.LoadAsset<Texture2D>("ledger")&&!b.LoadAsset("missing"),"miss");
        var set=b.LoadAssetWithSubAssets("Swatch");
        var icon=b.LoadAsset<Sprite>("swatch");
        var ink=b.LoadAsset<Texture2D>("Swatch");
        Need(set.Length==2&&set[0]==ink&&set[1]==icon&&icon.texture==ink,"subasset");
        Need(b.LoadAssetWithSubAssets<Sprite>("Swatch")[0]==icon&&b.LoadAssetWithSubAssets("Swatch",typeof(Texture2D))[0]==ink,"filter");
        Need(ink.width==16&&ink.height==8&&ink.mipmapCount==5&&ink.isReadable,"image");
        Take((int)ink.filterMode);Take((int)ink.wrapMode);Take((int)ink.format);
        for(int level=0;level<ink.mipmapCount;level++){
            var px=ink.GetPixels32(level);Take(px.Length);
            var c=px[px.Length/2];Take(c.r);Take(c.g);Take(c.b);Take(c.a);
        }
        Take(icon.pixelsPerUnit);Point(icon.pivot);Point(icon.bounds.size);Point(icon.bounds.center);
        Take(icon.rect.width);Take(icon.rect.height);Take(icon.rect.x);Take(icon.rect.y);
        var mesh=b.LoadAsset<Mesh>("Sail");
        Need(mesh&&mesh.vertexCount==4&&mesh.subMeshCount==1,"geometry");
        foreach(var v in mesh.vertices)Point(v);
        foreach(var v in mesh.normals)Point(v);
        foreach(var v in mesh.uv)Point(v);
        foreach(var i in mesh.triangles)Take(i);
        Point(mesh.bounds.center);Point(mesh.bounds.size);
        var prefab=b.LoadAsset<GameObject>("Lantern");
        Need(prefab&&prefab.GetComponent<MeshFilter>().sharedMesh==mesh&&prefab.transform.childCount==1,"dependencies");
        var copy=Instantiate(prefab);
        Need(copy!=prefab&&copy.GetComponent<MeshFilter>().sharedMesh==mesh,"instance");
        Need(copy.transform.GetChild(0).name=="Tip"&&!copy.transform.GetChild(0).gameObject.activeSelf,"child");
        Point(copy.transform.localPosition);Point(copy.transform.GetChild(0).position);
        Point(copy.GetComponent<BoxCollider>().size);Destroy(copy);
    }
    IEnumerator Run(){
        var dir=Path.Combine(Application.streamingAssetsPath,"ArchiveCheck");
        var rows=File.ReadAllText(Path.Combine(dir,"index.txt")).Trim().Split('\n');
        var raw=Path.Combine(dir,"raw");
        var chunk=Path.Combine(dir,"chunk");
        var crc=uint.Parse(rows[1].Split(' ')[2]);
        var version=Hash128.Parse(rows[1].Split(' ')[3]);
        var bundle=AssetBundle.LoadFromFile(Path.Combine(dir,"manifest"));
        var manifest=bundle.LoadAsset<AssetBundleManifest>("AssetBundleManifest");
        Need(manifest&&manifest.GetAllAssetBundles().Length==1&&manifest.GetAllAssetBundlesWithVariant().Length==0,"manifest");
        Need(manifest.GetAssetBundleHash("journey")==version&&manifest.GetDirectDependencies("journey").Length==0&&
            manifest.GetAllDependencies("journey").Length==0,"dependency hash");
        bundle.Unload(true);
        Need(!manifest,"manifest destroyed");
        bundle=AssetBundle.LoadFromFile(raw);
        Inspect(bundle);
        var saved=bundle.LoadAsset<TextAsset>("readme");
        bundle.Unload(false);
        Need(saved&&saved.text.Length>10,"detached asset");
        var packed=File.ReadAllBytes(chunk);
        bundle=AssetBundle.LoadFromMemory(packed,crc);
        Inspect(bundle);
        var destroyed=bundle.LoadAsset<TextAsset>("readme");
        bundle.Unload(true);
        Need(!destroyed,"unload asset");
        using(var stream=new MemoryStream(File.ReadAllBytes(Path.Combine(dir,"full")))){
            stream.Position=3;
            bundle=AssetBundle.LoadFromStream(stream,crc,4096);
            Inspect(bundle);bundle.Unload(true);
        }
        var create=AssetBundle.LoadFromFileAsync(Path.Combine(dir,requireEmbeddedTypes?"chunk":"lean"));
        int calls=0;
        create.completed+=op=>{if(op.isDone)calls++;};
        yield return create;
        Take(create.isDone?1:0);Take(calls);Take(create.progress);
        yield return null;
        Need(create.isDone&&calls==1&&create.progress==1,"async create "+calls+" "+create.progress);
        bundle=create.assetBundle;
        Inspect(bundle);
        var req=bundle.LoadAssetAsync<TextAsset>("readme.txt");
        yield return req;
        Need(req.isDone&&req.asset==bundle.LoadAsset("readme"),"load async");
        req=bundle.LoadAssetWithSubAssetsAsync("Swatch",typeof(Object));
        yield return req;
        Need(req.allAssets.Length==2&&req.asset==bundle.LoadAsset("Swatch"),"subassets async");
        req=bundle.LoadAllAssetsAsync<TextAsset>();yield return req;
        Need(req.allAssets.Length==2,"all async");
        var unload=bundle.UnloadAsync(true);yield return unload;
        Need(unload.isDone&&!bundle,"unload async");
        using(var stream=new MemoryStream(packed)){
            create=AssetBundle.LoadFromStreamAsync(stream);
            yield return create;
            Need(create.assetBundle&&create.assetBundle.Contains("Sail"),"async stream");
            create.assetBundle.Unload(true);
        }
        create=AssetBundle.LoadFromMemoryAsync(packed,crc);
        yield return create;
        Need(create.assetBundle&&create.assetBundle.Contains("Swatch"),"async memory");
        create.assetBundle.UnloadAsync(true).WaitForCompletion();
        var temp=Path.Combine(Application.temporaryCachePath,"poly-bundle-"+Guid.NewGuid().ToString("N"));
        var offset=new byte[packed.Length+71];
        Array.Copy(packed,0,offset,71,packed.Length);
        File.WriteAllBytes(temp,offset);
        bundle=AssetBundle.LoadFromFile(temp,crc,71);
        Need(bundle&&bundle.Contains("Sail"),"offset");bundle.Unload(true);
        create=AssetBundle.LoadFromFileAsync(temp,crc,71);yield return create;
        Need(create.assetBundle,"async offset");create.assetBundle.Unload(true);
        File.Delete(temp);
        foreach(var compression in new[]{BuildCompression.UncompressedRuntime,BuildCompression.LZ4Runtime}){
            Take((int)compression.compression);Take(compression.blockSize);Take((int)compression.level);
            var pack=AssetBundle.RecompressAssetBundleAsync(Path.Combine(dir,"full"),temp,compression,crc);
            yield return pack;
            Need(pack.success&&pack.result==AssetBundleLoadResult.Success&&pack.outputPath==temp,"recompress "+pack.humanReadableResult);
            bundle=AssetBundle.LoadFromFile(temp);
            Need(bundle&&bundle.Contains("Readme"),"recompressed contents");bundle.Unload(true);
            File.Delete(temp);
        }
        var u=new Uri(chunk);
        using(var request=UnityWebRequestAssetBundle.GetAssetBundle(u,crc)){
            var h=(DownloadHandlerAssetBundle)request.downloadHandler;
            Need(!h.autoLoadAssetBundle,"deferred default");
            h.autoLoadAssetBundle=true;
            yield return request.SendWebRequest();
            Need(request.result==UnityWebRequest.Result.Success&&h.isDownloadComplete,"bundle GET "+request.error);
            bundle=DownloadHandlerAssetBundle.GetContent(request);
            Need(bundle&&bundle==h.assetBundle&&bundle.Contains("Swatch"),"content");
        }
        Need(bundle,"handler disposal");bundle.Unload(true);
        var cached=new CachedAssetBundle("ps-"+Guid.NewGuid().ToString("N"),version);
        Need(Caching.ready&&!Caching.IsVersionCached(cached),"empty version");
        using(var request=UnityWebRequestAssetBundle.GetAssetBundle(u.AbsoluteUri,cached,crc)){
            var h=(DownloadHandlerAssetBundle)request.downloadHandler;
            h.autoLoadAssetBundle=false;
            yield return request.SendWebRequest();
            Need(request.result==UnityWebRequest.Result.Success&&h.isDownloadComplete,"cache insert "+request.error);
            Need(Caching.IsVersionCached(cached),"cached");
            var versions=new List<Hash128>();
            Caching.GetCachedVersions(cached.name,versions);
            Need(versions.Count==1&&versions[0]==cached.hash,"cached versions");
            bundle=h.assetBundle;
            Need(bundle&&bundle.Contains("readme"),"deferred activation");
            bundle.Unload(true);
        }
        using(var request=UnityWebRequestAssetBundle.GetAssetBundle(new Uri(Path.Combine(dir,"absent")),cached,crc)){
            yield return request.SendWebRequest();
            Need(request.result==UnityWebRequest.Result.Success,"cached replay "+request.error);
            bundle=DownloadHandlerAssetBundle.GetContent(request);
            Need(bundle&&bundle.Contains("Sail"),"cached data");bundle.Unload(true);
        }
        Need(Caching.ClearCachedVersion(cached.name,version)&&!Caching.IsVersionCached(cached),"eviction");
    }
    IEnumerator Start(){
        var steps=Run();
        while(true){
            bool next;
            try{next=steps.MoveNext();}catch(Exception e){failure=e.Message;yield break;}
            if(!next){complete=true;yield break;}
            yield return steps.Current;
        }
    }
}
