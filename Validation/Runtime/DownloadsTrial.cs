using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

public sealed class DownloadsTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[2048];
    public bool complete;
    public string failure;
    void Need(bool ok,string label){if(!ok)throw new Exception(label);checks++;}
    void Take(float x){samples[count++]=x;}
    static UnityWebRequest Request(int i,Uri uri,uint crc,uint version,Hash128 hash,CachedAssetBundle cache){
        string url=uri.AbsoluteUri;
        switch(i){
            case 0:return UnityWebRequestAssetBundle.GetAssetBundle(url);
            case 1:return UnityWebRequestAssetBundle.GetAssetBundle(uri);
            case 2:return UnityWebRequestAssetBundle.GetAssetBundle(url,crc);
            case 3:return UnityWebRequestAssetBundle.GetAssetBundle(uri,crc);
            case 4:return UnityWebRequestAssetBundle.GetAssetBundle(url,version,crc);
            case 5:return UnityWebRequestAssetBundle.GetAssetBundle(uri,version,crc);
            case 6:return UnityWebRequestAssetBundle.GetAssetBundle(url,hash,crc);
            case 7:return UnityWebRequestAssetBundle.GetAssetBundle(uri,hash,crc);
            case 8:return UnityWebRequestAssetBundle.GetAssetBundle(url,cache,crc);
            case 9:return UnityWebRequestAssetBundle.GetAssetBundle(uri,cache,crc);
        }
        DownloadHandlerAssetBundle h;
        switch(i){
            case 10:h=new DownloadHandlerAssetBundle(url,crc);break;
            case 11:h=new DownloadHandlerAssetBundle(url,version,crc);break;
            case 12:h=new DownloadHandlerAssetBundle(url,hash,crc);break;
            case 13:h=new DownloadHandlerAssetBundle(url,cache.name,hash,crc);break;
            default:h=new DownloadHandlerAssetBundle(url,cache,crc);break;
        }
        return new UnityWebRequest(url,UnityWebRequest.kHttpVerbGET,h,null);
    }
    IEnumerator Run(){
        string dir=Path.Combine(Application.streamingAssetsPath,"ArchiveCheck");
        var index=File.ReadAllText(Path.Combine(dir,"index.txt")).Trim().Split('\n')[1].Split(' ');
        var crc=uint.Parse(index[2]);
        var sample=File.ReadAllBytes(Path.Combine(dir,"chunk"));
        var cache=Caching.defaultCache;
        Need(cache.valid&&cache.ready&&!cache.readOnly&&Caching.cacheCount>0,"default");
        Need(Caching.GetCacheAt(cache.index)==cache&&cache==Caching.GetCacheByPath(cache.path),"cache identity");
        var paths=new List<string>();
        Caching.GetAllCachePaths(paths);
        Need(paths.Count==Caching.cacheCount&&paths.Contains(cache.path),"cache paths");
        var original=Caching.currentCacheForWriting;
        bool compress=Caching.compressionEnabled;
        try{
            Caching.currentCacheForWriting=cache;
            for(int i=0;i<15;i++){
                var key="ps-"+Guid.NewGuid().ToString("N");
                string file=Path.Combine(Application.temporaryCachePath,key);
                File.WriteAllBytes(file,sample);
                var uri=new Uri(file);
                var hash=Hash128.Parse(index[3]);
                uint version=(uint)(9+i);
                bool numeric=i==4||i==5||i==11;
                bool cached=i>=4&&i!=10;
                bool named=i==8||i==9||i==13||i==14;
                var custom=new CachedAssetBundle {name=key+"-cache",hash=hash};
                var id=new CachedAssetBundle(named?custom.name:key,numeric?new Hash128(0,0,0,version):hash);
                Caching.compressionEnabled=(i&1)==0;
                Need(Caching.compressionEnabled==((i&1)==0)&&!Caching.IsVersionCached(id),"before GET "+i);
                using(var q=Request(i,uri,crc,version,hash,custom)){
                    var h=(DownloadHandlerAssetBundle)q.downloadHandler;
                    Need(h!=null&&!h.autoLoadAssetBundle&&!h.isDownloadComplete&&q.method=="GET","constructor "+i);
                    h.autoLoadAssetBundle=(i&1)==1;
                    yield return q.SendWebRequest();
                    Need(q.result==UnityWebRequest.Result.Success&&h.isDone&&h.isDownloadComplete,"GET "+i+" "+q.error);
                    var b=DownloadHandlerAssetBundle.GetContent(q);
                    Need(b&&b==h.assetBundle&&b.Contains("Readme"),"content "+i);
                    var text=b.LoadAsset<TextAsset>("Readme");
                    var binary=b.LoadAsset<TextAsset>("Ledger").bytes;
                    Take(i);Take((int)q.result);Take(h.isDownloadComplete?1:0);Take(h.autoLoadAssetBundle?1:0);
                    Take(b.GetAllAssetNames().Length);Take(text.text.Length);Take(binary.Length);
                    Take(binary[257+i]);Take(binary[binary.Length-1-i]);
                    b.Unload(true);
                    Need(!text,"release");
                }
                File.Delete(file);
                bool hit=Caching.IsVersionCached(id);
                Need(hit==cached,"unexpected version "+i);
                Take(hit?1:0);
                if(cached){
                    var list=new List<Hash128>();
                    Caching.GetCachedVersions(id.name,list);
                    Need(list.Count==1&&list[0]==id.hash&&Caching.MarkAsUsed(id),"mark "+i);
                    Need(Caching.IsVersionCached(uri.AbsoluteUri,id.hash)==!named,"url version "+i);
                    if(!named)Need(Caching.MarkAsUsed(uri.AbsoluteUri,id.hash),"mark using URL "+i);
                    Need(Caching.ClearOtherCachedVersions(id.name,id.hash)&&Caching.IsVersionCached(id),"retain "+i);
                    bool cleared=i%2==0?Caching.ClearAllCachedVersions(id.name):Caching.ClearCachedVersion(id.name,id.hash);
                    Need(cleared&&!Caching.IsVersionCached(id),"clear "+i);
                }
            }
        }finally{
            Caching.currentCacheForWriting=original;
            Caching.compressionEnabled=compress;
        }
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
