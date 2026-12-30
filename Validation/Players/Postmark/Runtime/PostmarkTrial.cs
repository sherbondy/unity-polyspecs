using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.IO;
using System.Threading;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PostmarkTrial : MonoBehaviour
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

    string path, url;
    int exceptions;
    void CheckLog(string text,string stack,LogType kind){
        if(kind==LogType.Exception||kind==LogType.Error)++exceptions;
    }
    void Start() {
        Application.logMessageReceived+=CheckLog;
        path=Path.Combine(Application.temporaryCachePath, "profile "+Guid.NewGuid().ToString("N")+".json");
        url=new Uri(path).AbsoluteUri;
        WriteProfile().Forget();
    }
    const string Body="{\"name\":\"Lunación\",\"score\":77}";
    async UniTask WriteProfile(){
        try{
            Check(!File.Exists(path),"new file");
            File.WriteAllText(path, Body);
            Check(File.ReadAllText(path)==Body,"storage");
            Note(new Uri(url).IsFile); Note(url.Contains("%20")); Note(File.ReadAllBytes(path).Length);
            End();

            using(var read=UnityWebRequest.Get(url)){
                var op=read.SendWebRequest();
                var result=await op;
                Check(result==read && read.result==UnityWebRequest.Result.Success,"first read");
                Note(op.isDone); Note(read.isDone); Note((int)read.result);
                Note(read.responseCode); Note(read.downloadedBytes);
                Note(read.downloadHandler.text==Body);
                Check(read.downloadHandler.text==Body,"accented text");
                using(var late=new CancellationTokenSource()){
                    var finished=op.WithCancellation(late.Token,true);
                    late.Cancel();
                    Note(await finished==read);
                }
                End();
            }

            using(var cancel=new CancellationTokenSource())
            using(var pending=UnityWebRequest.Get("https://polyspecs.dev/icon.svg")){
                var op=pending.SendWebRequest();
                bool aborted=false;
                var wait=op.WithCancellation(cancel.Token,true);
                cancel.Cancel();
                try{await wait;}
                catch(OperationCanceledException e){
                    aborted=e.CancellationToken==cancel.Token;
                }
                Note(aborted);
                Check(aborted,"immediate cancellation");
                for(int i=0;i<160 && !op.isDone;i++)await UniTask.Delay(5,DelayType.Realtime);
                Check(op.isDone,"abort completes");
                Note(op.isDone); Note(pending.isDone); Note((int)pending.result);
                Note(pending.error!=null);
                End();
            }

            using(var next=UnityWebRequest.Get(url)){
                var op=next.SendWebRequest();
                var result=await op.ToUniTask(timing:PlayerLoopTiming.LastUpdate);
                Check(result==next && next.downloadHandler.text==Body,"retry");
                Note(result==next); Note((int)next.result); Note(next.downloadedBytes);
                Note(next.downloadHandler.text==Body); End();
            }

            File.Delete(path);
            using(var missing=UnityWebRequest.Get(url)){
                bool raised=false;
                var op=missing.SendWebRequest();
                try{await op.ToUniTask();}
                catch(UnityWebRequestException e){
                    raised=true;
                    Note((int)e.Result); Note(e.ResponseCode);
                    Note(!string.IsNullOrEmpty(e.Error));
                }
                Note(raised); Note(op.isDone); Note((int)missing.result); Note(missing.responseCode);
                Check(raised&&op.isDone&&missing.isDone,"missing file");
                End();
            }
        }
        finally{
            if(File.Exists(path))File.Delete(path);
            Application.logMessageReceived-=CheckLog;
            Note(File.Exists(path)); Note(exceptions);
            Check(exceptions==0,"request callback exception"); End();
            complete=true;
        }
    }
}
