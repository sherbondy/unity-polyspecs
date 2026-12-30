using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.IO;
using System.Threading;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SatelliteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    string path,url;
    int hits, flags, failures;
    void OnLog(string message,string trace,LogType kind) {
        if(kind==LogType.Exception || kind==LogType.Error) failures++;
    }
    void Start() {
        path=Path.Combine(Application.temporaryCachePath, "parallel "+Guid.NewGuid().ToString("N")+".txt");
        url=new Uri(path).AbsoluteUri;
        Application.logMessageReceived+=OnLog;
        Test().Forget();
    }
    void Record(AsyncOperation message) {
        ++hits;
        var op=(UnityWebRequestAsyncOperation)message;
        if(!op.isDone||!op.webRequest.isDone)++failures;
        if(op.webRequest.result==UnityWebRequest.Result.Success)flags|=1;
        else flags|=2;
    }
    async UniTask Test() {
        const string text="Crème brûlée 2";
        try{
            File.WriteAllText(path,text);
            using(var left=UnityWebRequest.Get(url))
            using(var right=UnityWebRequest.Get(url)){
                var a=left.SendWebRequest();
                var b=right.SendWebRequest();
                a.completed+=Record; b.completed+=Record;
                var reads=await UniTask.WhenAll(a.ToUniTask(),b.ToUniTask(timing:PlayerLoopTiming.LastUpdate));
                Note(reads.Item1==left);Note(reads.Item2==right);Note(left.downloadedBytes);Note(right.downloadedBytes);
                Note(DownloadHandlerBuffer.GetContent(left)==text);Note(DownloadHandlerBuffer.GetContent(right)==text);
                await UniTask.NextFrame();
                Note(hits); Note(flags);
                Check(hits==2 && flags==1,"both complete");
                End();
            }
            using(var source=new CancellationTokenSource())
            using(var pending=UnityWebRequest.Get("https://polyspecs.dev/icon.svg")){
                var c=pending.SendWebRequest();
                c.completed+=Record;
                var work=c.WithCancellation(source.Token,true).SuppressCancellationThrow();
                source.Cancel();
                var result=await work;
                Note(result.IsCanceled);Note(result.Result==null);
                Check(result.IsCanceled,"canceled operation");
                for(int i=0;i<160 && hits<3;i++)await UniTask.Delay(5,DelayType.Realtime);
                Note(hits);Note(flags);Note(pending.isDone);Note(c.isDone);Note((int)pending.result);
                Check(hits==3 && flags==3,"cancellation completes once");
                End();
            }
            DownloadHandler buffer;
            using(var retry=UnityWebRequest.Get(url)){
                retry.disposeDownloadHandlerOnDispose=false;
                buffer=retry.downloadHandler;
                var d=retry.SendWebRequest();
                d.completed+=Record;
                var result=await d.ToUniTask();
                Note(result==retry);Note((int)retry.result);
                Note(DownloadHandlerBuffer.GetContent(retry)==text);Note(buffer.isDone);
                await UniTask.NextFrame();
                Note(hits);Note(flags);Note(retry.downloadedBytes);
                Check(hits==4 && retry.result==UnityWebRequest.Result.Success,"retry");
                End();
            }
            using(buffer) {
                var copy=buffer.data;
                Note(buffer.isDone);Note(copy.Length);Note(buffer.text==text);Note(buffer.nativeData.Length);
                copy[0]=0;
                Check(buffer.text==text && buffer.data[0]!=0,"live retained buffer");
                Note(buffer.data[0]);End();
            }
            using(var raw=new UploadHandlerRaw(new byte[]{1,3,7})){
                Note(raw.data.Length);
                raw.Dispose();
                Note(raw.data==null);
                bool threw=false;
                try{Note(raw.progress);}
                catch(NullReferenceException){threw=true;}
                Note(threw);
                Check(threw,"released native pointer");
            }
            bool missing=false;
            try{DownloadHandlerBuffer.GetContent(null);}
            catch(NullReferenceException){missing=true;}
            Note(missing);
            using(var cold=UnityWebRequest.Get(url)){
                bool unfinished=false;
                try{DownloadHandlerBuffer.GetContent(cold);}
                catch(InvalidOperationException){unfinished=true;}
                Note(unfinished);Check(unfinished&&missing,"checked accessor");
            }
            End();
        }
        finally{
            Application.logMessageReceived-=OnLog;
            File.Delete(path);
            Note(hits);Note(failures);Note(File.Exists(path));
            Check(failures==0 && hits==4,"no late error");End();
            complete=true;
        }
    }
}
