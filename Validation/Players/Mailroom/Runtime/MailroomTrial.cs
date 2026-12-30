using System;
using UnityEngine;
using System.Collections;
using System.IO;
using UnityEngine.Networking;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MailroomTrial : MonoBehaviour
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

    string path, url;
    UnityWebRequestAsyncOperation aborted;
    UnityWebRequest pending;
    int order, results, flags, calls, sequence;
    void Complete(AsyncOperation op) {
        ++calls;
        sequence=sequence*10+order;
        if(op==aborted)flags|=1;
        if(op.isDone)flags|=2;
        if(pending.isDone)flags|=4;
        results=(int)pending.result;
    }
    void Snapshot(){
        Note(aborted.isDone); Note(pending.isDone); Note((int)pending.result);
        Note(pending.responseCode); Note(pending.error!=null);
        Note(calls); Note(sequence); Note(flags); Note(results);
    }
    IEnumerator Start(){
        path=Path.Combine(Application.temporaryCachePath,"round-trip "+Guid.NewGuid().ToString("N")+".txt");
        url=new Uri(path).AbsoluteUri;
        File.WriteAllText(path, "Done");
        // File reads can finish on the worker before SendWebRequest
        // returns. Use a remote request to exercise the pending abort path.
        pending=UnityWebRequest.Get("https://polyspecs.dev/icon.svg");
        order=1;
        aborted=pending.SendWebRequest();
        aborted.completed+=Complete;
        Check(!aborted.isDone&&!pending.isDone&&calls==0,"only abort an outstanding request");
        Snapshot();End();
        order=2;
        pending.Abort();
        Snapshot(); End();
        order=3;
        for(int i=0;i<150 && calls==0;i++)yield return new WaitForSecondsRealtime(.005f);
        Snapshot();
        Check(aborted.isDone&&pending.isDone&&calls==1,"one completion");
        Note(aborted.webRequest==pending);Note(pending.downloadHandler.isDone);End();
        order=4;
        pending.Dispose();
        pending.Dispose();
        int repeat=0;
        try{pending.Abort();}
        catch(NullReferenceException){repeat=1;}
        catch(ObjectDisposedException){repeat=2;}
        catch(InvalidOperationException){repeat=3;}
        catch(Exception){repeat=4;}
        Note(repeat);Note(pending.downloadHandler==null);
        Note(aborted.isDone);Note(aborted.webRequest==pending);
        Note(calls);
        End();
        File.Delete(path);
        using(var absent=UnityWebRequest.Get(url)){
            var miss=absent.SendWebRequest();
            yield return miss;
            Check(absent.isDone && miss.isDone && absent.result!=UnityWebRequest.Result.Success,"missing is error");
            Note((int)absent.result);Note(absent.responseCode); Note(absent.downloadedBytes);
            Note(absent.error!=null); Note(absent.downloadHandler.isDone);
            Note(absent.downloadHandler.data==null);
            End();
        }
        using(var existing=UnityWebRequest.Get(url)){
            var op=existing.SendWebRequest();
            yield return op;
            Note(op.isDone); Note(existing.result==UnityWebRequest.Result.ConnectionError);
            int after=0;
            op.completed+=finished=>{++after;};
            Note(after); yield return null; Note(after);
            Check(after==1,"late add");
            End();
        }
        var read=UnityWebRequest.Get(url);
        var buffer=read.downloadHandler;
        read.disposeDownloadHandlerOnDispose=false;
        read.Dispose();
        Note(read.downloadHandler==buffer);
        Note(read.disposeDownloadHandlerOnDispose);
        Note(buffer.isDone);
        read.disposeDownloadHandlerOnDispose=true;
        Note(read.disposeDownloadHandlerOnDispose);
        read.Dispose();
        int err=0;
        try{if(buffer.isDone)err=5;}
        catch(NullReferenceException){ err=1; }
        catch(ObjectDisposedException){ err=2; }
        catch(InvalidOperationException){ err=3; }
        catch(Exception){ err=4; }
        Note(err);
        Note(read.downloadHandler==buffer);
        buffer.Dispose();
        End();
        complete=true;
    }
}
