using System;
using UnityEngine;
using System.Collections;
using System.IO;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PigeonTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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
    int calls;
    bool callbackDone;
    sealed class CountData:DownloadHandlerScript
    {
        public int count,reads;
        public bool finished;
        public CountData():base(new byte[8]){}
        protected override bool ReceiveData(byte[] data,int size){
            count+=size;
            reads++;
            return true;
        }
        protected override void CompleteContent(){ finished=true; }
    }
    void Hit(AsyncOperation op){calls++;callbackDone=op.isDone;}
    void Status(UnityWebRequest x,UnityWebRequestAsyncOperation op){
        Note(x.isDone);Note(op.isDone);Note((int)x.result);Note(x.responseCode);
        Note(x.downloadedBytes);Note(x.error!=null);Note(x.downloadHandler?.isDone==true);
        Note(x.downloadProgress);Note(op.progress);
        Note(calls);Note(callbackDone);
    }
    IEnumerator Start(){
        path=Path.Combine(Application.temporaryCachePath,"card "+Guid.NewGuid().ToString("N")+".bin");
        url=new Uri(path).AbsoluteUri;
        string copy=path+".copy";
        for(int i=0;i<10;i++){
            int length=i<4?new[]{0,5,4096,131072}[i]:21;
            if(i==6)File.Delete(path);
            else File.WriteAllBytes(path,new byte[length]);
            var handler=i==4||i==5?new CountData():null;
            using(var x=handler!=null?new UnityWebRequest(url,"GET",handler,null)
                :i==7?new UnityWebRequest(url,"GET",new DownloadHandlerFile(copy),null)
                :i==8?UnityWebRequest.Head(url):i==9?UnityWebRequest.Delete(url):UnityWebRequest.Get(url)){
                calls=0;callbackDone=false;
                var op=x.SendWebRequest();
                op.completed+=Hit;
                // The worker may finish before the first managed read. Both
                // orders must deliver exactly one event with a complete op.
                if(i==5)x.Abort();
                Check(calls==0||calls==1&&callbackDone,"premature callback");
                for(int n=0;n<160&&calls==0;n++)yield return new WaitForSecondsRealtime(.005f);
                Status(x,op);
                if(handler!=null){Note(handler.count);Note(handler.reads);Note(handler.finished);}
                if(i==7)Note(File.Exists(copy)?File.ReadAllBytes(copy).Length:-1);
                Note(File.Exists(path));
                Check(calls==1&&callbackDone&&op.isDone&&x.isDone,"finish once");
                if(i==4)Check(handler.finished&&handler.count==length&&handler.reads==3,"chunk sequence");
                if(i<5||i==7)Check(x.result==UnityWebRequest.Result.Success,"local file");
                End();
            }
        }
        if(File.Exists(path))File.Delete(path);
        if(File.Exists(copy))File.Delete(copy);
        complete=true;
    }
}
