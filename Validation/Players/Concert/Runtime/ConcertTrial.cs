using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using UnityEngine.LowLevel;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ConcertTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    int callback,step;
    void LateUpdate(){step++;}
    async UniTask<int> Collect(CancellationToken token){
        int n=Time.frameCount;
        await UniTask.NextFrame(cancellationToken:token);
        callback++;return Time.frameCount-n;
    }
    void Start(){ Trial().Forget(); }
    async UniTask Trial(){
        Check(PlayerLoopHelper.IsInjectedUniTaskPlayerLoop(),"inject");
        Note(PlayerLoopHelper.IsInjectedUniTaskPlayerLoop());
        Note(PlayerLoopHelper.IsMainThread);
        PlayerLoopHelper.DumpCurrentPlayerLoop();
        var action=UniTask.UnityAction<int,int,bool,string>(async (a,b,active,message)=>{
            await UniTask.Yield(PlayerLoopTiming.LastPreLateUpdate);
            if(active)callback+=a*b+message.Length;
        });
        action(5,2,true,"new");
        End();
        int before=step;
        await UniTask.WaitForEndOfFrame();
        Note(step>before); Note(callback);
        Check(callback==13,"event");
        var cancel=new CancellationTokenSource();
        cancel.Cancel();
        try{await UniTask.WaitForEndOfFrame(cancel.Token);Note(false);}
        catch(OperationCanceledException){Note(true);}
        cancel.Dispose();End();
        var pending=new UniTaskCompletionSource<int>();
        try{await pending.Task.Timeout(TimeSpan.FromMilliseconds(30),DelayType.DeltaTime);Note(false);}
        catch(TimeoutException){Note(true);}
        Note(pending.TrySetResult(21)); End();
        var token=new CancellationTokenSource();
        int result=await Collect(token.Token).Timeout(TimeSpan.FromSeconds(2),DelayType.DeltaTime);
        Note(result>=1);Note(callback);
        Check(callback==14,"collect");
        End(); complete=true;token.Dispose();
    }
}
