using System;
using UnityEngine;
using System.Collections;
using System.IO;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PacketTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    int events;
    sealed class Counter:DownloadHandlerScript {
        public int bytes;
        protected override bool ReceiveData(byte[] data,int length){bytes+=length;return true;}
    }

    void Finish(AsyncOperation operation){
        events++;
        Check(operation.isDone,"notification after operation");
    }

    IEnumerator Start(){
        const string url="https://polyspecs.dev/icon.svg";
        var path=Path.Combine(Application.temporaryCachePath,"transfer "+Guid.NewGuid().ToString("N")+".bin");
        for(int i=0;i<6;i++){
            DownloadHandler h;
            if(i==0)h=new DownloadHandlerBuffer();
            else if(i==1)h=new DownloadHandlerAssetBundle(url,0);
            else if(i==2)h=new DownloadHandlerFile(path){removeFileOnAbort=true};
            else if(i==3)h=new DownloadHandlerTexture();
            else if(i==4)h=new DownloadHandlerAudioClip(url,AudioType.WAV);
            else h=new Counter();
            using(h)
            using(var r=new UnityWebRequest(url,"GET",h,null)){
                r.disposeDownloadHandlerOnDispose=false;
                events=0;
                Note(h.isDone);
                if(h is DownloadHandlerAssetBundle init){
                    Note(init.autoLoadAssetBundle);Note(init.isDownloadComplete);
                    init.autoLoadAssetBundle=true;
                    Note(init.isDone);Note(init.isDownloadComplete);
                }
                var op=r.SendWebRequest();
                op.completed+=Finish;
                Check(!op.isDone,"pending request");
                Note(h.isDone);
                if(h is DownloadHandlerAssetBundle boot)Note(boot.isDownloadComplete);
                r.Abort();
                r.Abort();
                Note(h.isDone);Note(r.isDone);Note(op.isDone);Note(events);
                for(int n=0;n<150&&events==0;n++)yield return new WaitForSecondsRealtime(.005f);
                Note(h.isDone);Note(r.isDone);Note(op.isDone);Note(events);
                Note((int)r.result); Note(r.downloadedBytes);
                if(h is DownloadHandlerAssetBundle bundle)Note(bundle.isDownloadComplete);
                if(h is Counter script)Note(script.bytes);
                Check(events==1&&r.isDone&&r.result==UnityWebRequest.Result.ConnectionError,"one terminal cancellation");
                r.Dispose();
                Note(h.isDone);Note(op.isDone);Note(events);
                End();
            }
        }
        Note(File.Exists(path));
        if(File.Exists(path))File.Delete(path);
        End();
        complete=true;
    }
}
