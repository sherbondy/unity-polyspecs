using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

public sealed class FreightTrial : MonoBehaviour
{
    public string[] origins;
    public int checks,count;
    public float[] samples=new float[1024];
    public bool complete;
    public string failure;
    void Need(bool ok,string label){if(!ok)throw new Exception(label);checks++;}
    void Take(float x){samples[count++]=x;}
    IEnumerator Run(){
        foreach(var origin in origins){
            string root=origin+"/payload/";
            string[] rows;
            using(var q=UnityWebRequest.Get(root+"index.txt")){
                yield return q.SendWebRequest();
                Need(q.result==UnityWebRequest.Result.Success,"version index "+q.error);
                rows=q.downloadHandler.text.Trim().Split('\n');
            }
            Hash128 hash;
            using(var q=UnityWebRequestAssetBundle.GetAssetBundle(new Uri(root+"manifest"))){
                yield return q.SendWebRequest();
                Need(q.result==UnityWebRequest.Result.Success,"manifest GET "+q.error);
                var b=DownloadHandlerAssetBundle.GetContent(q);
                var table=b.LoadAsset<AssetBundleManifest>("assetbundlemanifest");
                hash=table.GetAssetBundleHash("journey");
                Need(hash==Hash128.Parse(rows[1].Split(' ')[3]),"manifest hash");
                b.Unload(true);
            }
            var cached=new CachedAssetBundle("ps"+Guid.NewGuid().ToString("N"),hash);
            try{
                for(int i=0;i<5;i++){
                    var row=rows[i>2?1:i].Split(' ');
                    string path=i<3?row[0]:i==3?"link":"absent";
                    uint crc=uint.Parse(row[2]);
                    var uri=new Uri(root+path);
                    using(var q=i<3?UnityWebRequestAssetBundle.GetAssetBundle(uri,crc):
                        UnityWebRequestAssetBundle.GetAssetBundle(uri,cached,crc)){
                        q.timeout=12;
                        q.SetRequestHeader("X-Lab","raven");
                        q.SetRequestHeader("Authorization","Bearer sample-only");
                        var h=(DownloadHandlerAssetBundle)q.downloadHandler;
                        h.autoLoadAssetBundle=i%2==0;
                        yield return q.SendWebRequest();
                        Need(q.result==UnityWebRequest.Result.Success&&h.isDownloadComplete,"data GET "+i+" "+q.error);
                        if(i<4){
                            Need(q.responseCode==200,"status "+i);
                            Need(q.GetResponseHeader("X-Lab-Custom")=="yes"&&q.GetResponseHeader("X-Lab-Auth")=="yes","headers "+i);
                            Need(q.GetResponseHeader("ETag")=="\""+row[1]+"-85\"","etag "+i);
                            Need(q.downloadedBytes==ulong.Parse(row[1]),"bytes "+i+" "+q.downloadedBytes);
                        }
                        var b=h.assetBundle;
                        Need(b&&b==DownloadHandlerAssetBundle.GetContent(q),"asset access");
                        var image=b.LoadAsset<Texture2D>("Swatch");
                        var sprite=b.LoadAsset<Sprite>("Swatch");
                        Need(sprite&&image&&sprite.texture==image,"sprite relation");
                        var pixels=image.GetPixels32();
                        var bytes=b.LoadAsset<TextAsset>("ledger").bytes;
                        Need(bytes.Length==262273,"ledger");
                        Take(i);Take((int)q.result);Take(image.width);Take(image.height);
                        Take(pixels[71].r);Take(pixels[71].g);Take(pixels[71].b);Take(pixels[71].a);
                        Take(bytes.Length);Take(bytes[32768]);Take(bytes[201319]);
                        b.Unload(true);
                        if(i>=3)Need(Caching.IsVersionCached(cached),"versioned cache");
                    }
                }
            }finally{
                Caching.ClearCachedVersion(cached.name,cached.hash);
            }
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
