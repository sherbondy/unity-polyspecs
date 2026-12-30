using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using System.Threading.Tasks;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TurbineTrial : MonoBehaviour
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

    int published;
    int signaled;
    int busy;
    int calls;
    int first;
    int second;
    int lazyRuns;
    int lazyFinish;
    int ordinary;
    int exceptional;
    int cancelled;
    int asTask;
    int switchResult;
    int switchUnsafe;
    int flow;
    int contextResult;
    int taskResult;
    int running;
    void Done(){Interlocked.Increment(ref published);}
    void Start()
    {
        if(Interlocked.Exchange(ref running,1)!=0)return;
        var source=new UniTaskCompletionSource<int>();
        var lazy=new AsyncLazy<int>(()=>{lazyRuns++;return source.Task;});
        var firstRead=lazy.Task;
        var secondRead=lazy.Task;
        Note(firstRead.Status==UniTaskStatus.Pending); Note(secondRead.Status==UniTaskStatus.Pending);
        Note(lazyRuns);
        source.TrySetResult(21);
        Note(firstRead.GetAwaiter().GetResult()); Note(lazy.GetAwaiter().GetResult());
        Note(secondRead.GetAwaiter().GetResult());
        var once=new AsyncLazy(()=>{lazyFinish++;return UniTask.CompletedTask;});
        once.GetAwaiter().GetResult();
        once.Task.GetAwaiter().GetResult();
        Note(lazyFinish);
        Check(lazyRuns==1&&lazyFinish==1,"once");
        End();
        var cts=new CancellationTokenSource();
        var token=cts.Token;
        Note(token!=CancellationToken.None);
        var a=token.RegisterWithoutCaptureExecutionContext(()=>{first++;});
        var b=token.RegisterWithoutCaptureExecutionContext(x=>second+=(int)x,4);
        var ready=token.WaitUntilCanceled().GetAwaiter();
        Note(ready.IsCompleted);
        ready.OnCompleted(()=>Interlocked.Increment(ref calls));
        cts.Cancel();
        Note(ready.IsCompleted);ready.GetResult();
        Note(first);Note(second);Note(calls);
        a.Dispose();b.Dispose();cts.Dispose();
        Check(first==1&&second==4&&calls==1,"listeners");
        End();
        var completion=new UniTaskCompletionSource<int>();
        var pending=completion.Task.AsTask();
        var adapted=pending.AsUniTask(false);
        var chained=adapted.GetAwaiter();
        chained.OnCompleted(()=>{asTask=chained.GetResult();Done();});
        Note(pending.IsCompleted);
        completion.TrySetResult(64);
        Note(pending.IsCompleted);Note(pending.Result);
        Check(pending.Result==64,"transfer");
        End();
        var dispatch=UniTask.SwitchToThreadPool().GetAwaiter();
        dispatch.OnCompleted(()=>{dispatch.GetResult();switchResult=Thread.CurrentThread.IsThreadPoolThread?11:12;Done();});
        dispatch.UnsafeOnCompleted(()=>{dispatch.GetResult();switchUnsafe=Thread.CurrentThread.IsThreadPoolThread?13:14;Done();});
        var pool=UniTask.SwitchToTaskPool().GetAwaiter();
        pool.OnCompleted(()=>{pool.GetResult();taskResult=15;Done();});
        pool.UnsafeOnCompleted(()=>{pool.GetResult();Interlocked.Decrement(ref busy);Done();});
        var sync=new SynchronizationContext();
        var context=UniTask.SwitchToSynchronizationContext(sync).GetAwaiter();
        context.OnCompleted(()=>{context.GetResult();contextResult=16;Done();});
        var local=new AsyncLocal<int>();local.Value=30;
        UniTask.SwitchToThreadPool().GetAwaiter().OnCompleted(()=>{flow=local.Value;Done();});
        var task=Task.FromResult(19).AsUniTask(false).GetAwaiter();
        task.OnCompleted(()=>{ordinary=task.GetResult();Done();});
        var failed=Task.FromException<int>(new InvalidOperationException("closed")).AsUniTask(false).GetAwaiter();
        failed.OnCompleted(()=>{
            try{failed.GetResult();}catch(InvalidOperationException e){exceptional=e.Message=="closed"?1:-1;}
            Done();
        });
        var canceled=Task.FromCanceled<int>(new CancellationToken(true)).AsUniTask(false).GetAwaiter();
        canceled.OnCompleted(()=>{
            try{canceled.GetResult();}catch(OperationCanceledException e){cancelled=e.CancellationToken.IsCancellationRequested?2:1;}
            Done();
        });
        Volatile.Write(ref signaled,1);
    }
    void Update()
    {
        if(complete||Volatile.Read(ref signaled)==0||Volatile.Read(ref published)<10)return;
        Note(switchResult);Note(switchUnsafe); Note(published);Note(flow);
        Check(switchResult==11&&switchUnsafe==13,"workers");
        End();
        Note(busy);Note(taskResult);Note(asTask);
        Check(asTask==64&&busy==-1,"scheduler");
        End();
        Note(contextResult); End();
        Note(ordinary);Note(exceptional);Note(cancelled);
        Check(ordinary==19&&exceptional==1&&cancelled>0,"finish");
        End(); complete=true;
    }
}
