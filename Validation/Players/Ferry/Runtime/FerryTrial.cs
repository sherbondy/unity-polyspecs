using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FerryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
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

    void Start(){Trial().Forget();}
    async UniTask Trial(){
        var berth=new GameObject("Berth").transform;
        var model=new GameObject("Passenger");
        var child=new GameObject("Ticket");
        child.transform.SetParent(model.transform,false);
        child.transform.localPosition=new Vector3(1,2,-3);
        using(var token=new CancellationTokenSource()){
            var op=UnityEngine.Object.InstantiateAsync(model,7,berth);
            op.allowSceneActivation=false;
            var arrival=op.ToUniTask(cancellationToken:token.Token);
            Check(!op.isDone,"async");
            Note(berth.childCount); Note(arrival.Status==UniTaskStatus.Pending); End();
            int wait=0;
            while(!op.IsWaitingForSceneActivation()&&wait++<120)await UniTask.NextFrame();
            Check(op.IsWaitingForSceneActivation(),"suspended");
            Note(!op.isDone);Note(berth.childCount); End();
            op.allowSceneActivation=true;
            var passengers=await arrival;
            Note(passengers.Length);Note(berth.childCount);
            Check(passengers.Length==7,"received");
            foreach(var clone in passengers){
                Note(clone!=model);Note(clone.transform.parent==berth);
                Note(clone.transform.childCount);
                Note(clone.transform.GetChild(0).localPosition);
            }
            Note(ReferenceEquals(passengers,op.Result));
            var fast=await op.ToUniTask();
            Note(ReferenceEquals(passengers,fast));End();
            var another=UnityEngine.Object.InstantiateAsync(child.transform,2,berth);
            another.allowSceneActivation=false;
            var stopped=another.WithCancellation(token.Token,true);
            token.Cancel();
            var (canceled,discarded)=await stopped.SuppressCancellationThrow();
            Note(canceled); Note(discarded==null);
            another.Cancel();
            Note(berth.childCount); End();
            Destroy(berth.gameObject);Destroy(model);
            await UniTask.NextFrame();
            Note(berth==null);Note(model==null);Note(passengers[0]==null);End();
        }
        complete=true;
    }
}
