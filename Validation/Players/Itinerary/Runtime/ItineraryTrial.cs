using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using U = UnityEngine.Object;
using System.IO;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ItineraryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public TextAsset cargo;
    void Start() { Sail().Forget(); }

    async UniTask Sail() {
        var route = Resources.LoadAsync<TextAsset>("routes");
        TextAsset map = (TextAsset)await route;
        Check(map&&map.name=="routes","resource");
        var data=map.bytes;
        Note(route.isDone); Note(data.Length);
        foreach(var b in data)Note(b);
        var mapAgain = await Resources.LoadAsync<TextAsset>("routes").ToUniTask();
        Note(mapAgain==map);
        End();

        var open = AssetBundle.LoadFromMemoryAsync(cargo.bytes);
        var bundle = await open.ToUniTask();
        Check(bundle && bundle.name=="coast","bundle");
        Note(open.isDone); Note(open.assetBundle==bundle);
        Note(bundle.Contains("assets/routes/north.txt")); Note(bundle.GetAllAssetNames().Length); End();

        var query=bundle.LoadAssetAsync<TextAsset>("assets/routes/north.txt");
        var north = (TextAsset)await query;
        Check(north.text=="Northern quay","first");
        Note(query.asset==north);Note(north.text.Length); Note(north.name=="north"); End();

        var full=bundle.LoadAllAssetsAsync<TextAsset>();
        var loaded=await full.AwaitForAllAssets();
        int northCount=0,southCount=0;
        foreach(var value in loaded){
            if(value==north)northCount++;
            if(((TextAsset)value).text=="South pier")southCount++;
        }
        Check(loaded.Length==2&&northCount==1&&southCount==1,"manifest");
        Note(loaded.Length); Note(northCount); Note(southCount); Note(full.isDone); End();

        var stopped=new CancellationTokenSource();
        stopped.Cancel();
        var later = bundle.LoadAssetAsync<TextAsset>("assets/routes/south.txt");
        bool cancelled=false;
        try { await later.WithCancellation(stopped.Token); }
        catch(OperationCanceledException e) { cancelled=true; Note(e.CancellationToken==stopped.Token); }
        Check(cancelled,"cancel"); Note(cancelled); stopped.Dispose();
        Note(((TextAsset)await later.ToUniTask()).text=="South pier");
        End();

        var root=new GameObject("Dock");
        var parcel=new GameObject("Parcel");
        parcel.transform.localScale=new Vector3(1,2,3);
        var build=U.InstantiateAsync(parcel,(int)data[0],root.transform);
        var fleet=await build.ToUniTask();
        Check(fleet.Length==3&&root.transform.childCount==3,"convoy");
        Note(build.isDone); Note(fleet.Length); Note(root.transform.childCount);
        for(int i=0;i<fleet.Length;i++){
            fleet[i].transform.localPosition=new Vector3(data[1+i],0,i);
            Note(fleet[i]!=parcel); Note(fleet[i]==build.Result[i]); Note(fleet[i].transform.parent==root.transform);
            Note(fleet[i].transform.localScale); Note(fleet[i].transform.position);
        }
        End();

        await bundle.UnloadAsync(false).ToUniTask();
        Check(north&&north.text=="Northern quay","retain");
        Note(north.text.Length); Note(((TextAsset)later.asset).name=="south");
        Destroy(root); Destroy(parcel); await UniTask.NextFrame();
        Note(root==null); Note(fleet[1]==null); Note(parcel==null); End();
        string path=Path.Combine(Application.temporaryCachePath,"coast "+Guid.NewGuid().ToString("N")+".bundle");
        File.WriteAllBytes(path,cargo.bytes);
        string uri=new Uri(path).AbsoluteUri;
        for(int pass=0;pass<2;pass++){
            var h=new DownloadHandlerAssetBundle(uri,0);
            using(var request=new UnityWebRequest(uri,"GET",h,null)){
                Note(h.isDone); Note(h.isDownloadComplete); Note(h.autoLoadAssetBundle);
                h.autoLoadAssetBundle=pass==1;
                Note(h.isDone); Note(h.isDownloadComplete); Note(h.autoLoadAssetBundle);
                var pending=request.SendWebRequest();
                var finished=await pending.ToUniTask();
                Note(h.isDone); Note(h.isDownloadComplete);
                Note(pending.isDone); Note(finished==request); Note((int)finished.result);
                var current=DownloadHandlerAssetBundle.GetContent(request);
                Check(current&&current==h.assetBundle&&current.name=="coast","downloaded archive");
                var text=current.LoadAsset<TextAsset>("assets/routes/south.txt");
                Check(text && text.text=="South pier","downloaded asset");
                Note(text.text.Length);
                Note(h.isDone); Note(h.isDownloadComplete);
                await current.UnloadAsync(true).ToUniTask();
                Note(text==null); Note(h.isDone); Note(h.isDownloadComplete);
                End();
            }
        }
        File.Delete(path);
        complete=true;
    }
}
