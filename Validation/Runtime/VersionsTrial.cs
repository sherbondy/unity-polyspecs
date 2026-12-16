using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Networking;
#pragma warning disable 0618 // Include the Unity 6 compatibility overloads.

public sealed class VersionsTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[2048];
    void Need(bool value,string label){if(!value)throw new Exception(label);checks++;}
    void Take(int n){samples[count++]=n;}
    void All(AssetBundle b){
        Need(b&&!b.mainAsset,"main object");
        var names=b.AllAssetNames();
        Need(names.Length==5&&names.SequenceEqual(b.GetAllAssetNames()),"names");
        foreach(var name in names)Take(name.Length);
        var mesh=b.LoadAsset<Mesh>("sail");
        Take(mesh.vertexCount);Take(mesh.triangles.Length);
        var text=b.LoadAsset<TextAsset>("readme");
        Take(text.text.Length);
        b.Unload(true);
        Need(!b&&!mesh&&!text,"release");
    }
    IEnumerator Run(){
        string dir=Path.Combine(Application.streamingAssetsPath,"ArchiveCheck");
        var path=Path.Combine(dir,"chunk");
        var row=File.ReadAllText(Path.Combine(dir,"index.txt")).Trim().Split('\n')[1].Split(' ');
        var crc=uint.Parse(row[2]);
        var data=File.ReadAllBytes(path);
        var init=AssetBundle.memoryBudgetKB;
        try{
            foreach(var size in new uint[]{2048,65535,131072,131073,196608,262144,524288}){
                AssetBundle.memoryBudgetKB=size;
                Take((int)AssetBundle.memoryBudgetKB);
            }
        }finally{AssetBundle.memoryBudgetKB=init;}
        All(AssetBundle.LoadFromFile(path,crc));
        All(AssetBundle.LoadFromMemory(data));
        using(var stream=new MemoryStream(data))All(AssetBundle.LoadFromStream(stream));
        using(var stream=new MemoryStream(data))All(AssetBundle.LoadFromStream(stream,crc));
        using(var stream=new MemoryStream(data)){
            var start=AssetBundle.LoadFromStreamAsync(stream,crc);
            yield return start;
            All(start.assetBundle);
        }
        using(var stream=new MemoryStream(data)){
            var start=AssetBundle.LoadFromStreamAsync(stream,crc,512);
            yield return start;
            All(start.assetBundle);
        }
        var create=AssetBundle.LoadFromFileAsync(path,crc);
        yield return create;
        All(create.assetBundle);
        create=AssetBundle.LoadFromMemoryAsync(data);
        yield return create;
        var b=create.assetBundle;
        var task=b.LoadAssetAsync("swatch");
        yield return task;
        Need(task.asset==b.LoadAsset("Swatch"),"single");
        task=b.LoadAssetWithSubAssetsAsync<Sprite>("Swatch");
        yield return task;
        Need(task.allAssets.Length==1&&task.asset is Sprite,"typed sprites");
        task=b.LoadAssetWithSubAssetsAsync("Swatch");
        yield return task;
        Need(task.allAssets.Length==2&&task.asset is Texture2D,"subassets");
        task=b.LoadAllAssetsAsync();
        yield return task;
        Need(task.allAssets.Length==6,"contents");
        All(b);
        string root=Path.Combine(Application.temporaryCachePath,"ps-"+Guid.NewGuid().ToString("N"));
        string key="board-"+Guid.NewGuid().ToString("N");
        string p=Path.Combine(root,"a");
        string q=Path.Combine(root,"b");
        Directory.CreateDirectory(p);
        Directory.CreateDirectory(q);
        var orig=Caching.currentCacheForWriting;
        int n=Caching.cacheCount;
        Cache a=default,other=default;
        try{
            bool missing=false,duplicate=false,empty=false,badList=false;
            try{Caching.AddCache(Path.Combine(root,"absent"));}catch(ArgumentException){missing=true;}
            try{Caching.AddCache("");}catch(ArgumentNullException){empty=true;}
            try{Caching.GetCachedVersions(key,null);}catch(ArgumentNullException){badList=true;}
            Need(missing&&empty&&badList,"argument validation");
            a=Caching.AddCache(p);
            try{Caching.AddCache(p);}catch(InvalidOperationException){duplicate=true;}
            Need(duplicate,"duplicate directory");
            other=Caching.AddCache(q);
            Caching.currentCacheForWriting=a;
            var stop=Time.realtimeSinceStartupAsDouble+15;
            while((!a.ready||!other.ready)&&Time.realtimeSinceStartupAsDouble<stop)yield return null;
            Need(!a.Equals(null)&&!a.Equals("cache")&&!a.Equals(other),"value type tests");
            Need(a.valid&&a.ready&&other.ready&&!a.readOnly&&a!=other&&Caching.cacheCount==n+2,"add");
            Need(a==Caching.GetCacheAt(a.index)&&other==Caching.GetCacheByPath(q)&&a.path==p,"find");
            var again=Caching.GetCacheByPath(p);
            Need(a.Equals(again)&&a.Equals((object)again)&&a.GetHashCode()==again.GetHashCode(),"value semantics");
            Caching.MoveCacheBefore(other,a);
            Need(other.index<a.index,"before");Take(a.index-other.index);
            Caching.MoveCacheAfter(other,a);
            Need(other.index>a.index,"after");Take(other.index-a.index);
            a.expirationDelay=4321;
            Need(a.expirationDelay==4321,"expiry");
            Take(a.expirationDelay);Take(Caching.cacheCount-n);Take(a.readOnly?1:0);
            a.maximumAvailableStorageSpace=8388608;
            Need(a.maximumAvailableStorageSpace==8388608L&&a.spaceFree>0&&a.spaceOccupied==0,"quota");
            var versions=new List<Hash128>();
            for(int i=0;i<3;i++){
                var hash=new Hash128(0,0,0,(uint)(31+i));
                var id=new CachedAssetBundle(key,hash);
                using(var request=UnityWebRequestAssetBundle.GetAssetBundle(new Uri(path),id,crc)){
                    yield return request.SendWebRequest();
                    Need(request.result==UnityWebRequest.Result.Success,"cached transfer "+i+" "+request.error);
                    var bundle=DownloadHandlerAssetBundle.GetContent(request);
                    Need(bundle,"downloaded");
                    var text=bundle.LoadAsset<TextAsset>("Readme");
                    Take(text.bytes.Length);Take(bundle.GetAllAssetNames().Length);
                    bundle.Unload(true);
                }
                Need(Caching.IsVersionCached(key,31+i)&&Caching.MarkAsUsed(key,31+i),"integer versions");
                Need(a.spaceOccupied>0&&other.spaceOccupied==0,"current cache");
                versions.Clear();
                Caching.GetCachedVersions(key,versions);
                Need(versions.Count==i+1,"version list");Take(versions.Count);
            }
            Need(Caching.GetVersionFromCache(key)==-1,"legacy");
            Need(Caching.ClearOtherCachedVersions(key,new Hash128(0,0,0,32)),"retain");
            Need(Caching.IsVersionCached(key,32)&&!Caching.IsVersionCached(key,31),"version retained");
            versions.Clear();
            Caching.GetCachedVersions(key,versions);
            Need(versions.Count==1&&versions[0]==new Hash128(0,0,0,32),"surviving version");
            Take(versions.Count);
            Caching.GetCachedVersions(key,versions);
            Need(versions.Count==2&&versions[0]==versions[1],"versions append");
            var paths=new List<string>{"stale"};
            Caching.GetAllCachePaths(paths);
            Need(paths.Count==n+2&&paths[a.index]==a.path&&paths[other.index]==q,"paths replace");
            Take(versions.Count);Take(paths.Count-n);
            Need(a.ClearCache(65535)&&Caching.IsVersionCached(key,32),"age filter");
            Need(a.ClearCache()&&!Caching.IsVersionCached(key,32),"clear own");
            Caching.currentCacheForWriting=orig;
            Need(Caching.RemoveCache(a)&&!a.valid,"remove own");
            Need(Caching.RemoveCache(other)&&!other.valid&&Caching.cacheCount==n,"remove second");
        }finally{
            Caching.currentCacheForWriting=orig;
            Caching.ClearAllCachedVersions(key);
            if(a.valid)Caching.RemoveCache(a);
            if(other.valid)Caching.RemoveCache(other);
            if(Directory.Exists(root))Directory.Delete(root,true);
        }
        Need(!Directory.Exists(root),"retired");
    }
    IEnumerator Start(){
        var steps=Run();
        using var cleanup=(IDisposable)steps;
        while(true){
            bool next;
            try{next=steps.MoveNext();}catch(Exception e){failure=e.Message;yield break;}
            if(!next){complete=true;yield break;}
            yield return steps.Current;
        }
    }
}
