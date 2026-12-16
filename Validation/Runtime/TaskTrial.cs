// Exercise ordinary C# async state machines, independently of any async library.
using System;
using System.Threading.Tasks.Sources;
using System.Runtime.CompilerServices;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

public sealed class TaskTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool finished;
    int ticks, signals, cleanups;
    bool started;
    TaskCompletionSource<int> fromUpdate;
    void Check(bool ok,string step)
    {
        if(!ok)throw new Exception("Tasks "+checks+" "+step);
        ++checks;
    }

    void Update()
    {
        ++ticks;
        if(fromUpdate!=null && !fromUpdate.Task.IsCompleted)fromUpdate.SetResult(ticks);
    }

    async Task<T> RoundTrip<T>(T value,bool delayed)
    {
        try{
            if(delayed)await Task.Yield();
            return value;
        }
        finally{++cleanups;}
    }

    async Task<int> WaitForReady(Task<int> source)
    {
        int v=await source;
        return v+2;
    }

    async Task<int> Recover(Task<int> source)
    {
        try{return await source;}
        catch(InvalidOperationException){await Task.Yield();return -5;}
        finally{++cleanups;}
    }

    async ValueTask<int> Value(int n,bool wait)
    {
        if(wait)await Task.Yield();
        return n*2;
    }

    async Task Fails()
    {
        await Task.Yield();
        throw new InvalidOperationException("chip");
    }

    readonly struct ReturnNext : INotifyCompletion
    {
        readonly int value;
        public ReturnNext(int value){this.value=value;}
        public ReturnNext GetAwaiter()=>this;
        public bool IsCompleted=>false;
        void INotifyCompletion.OnCompleted(Action step){Task.Yield().GetAwaiter().OnCompleted(step);}
        public int GetResult()=>value;
    }

    sealed class Critical : ICriticalNotifyCompletion
    {
        public Critical GetAwaiter()=>this;
        public bool IsCompleted=>false;
        public void OnCompleted(Action step){throw new InvalidOperationException("Wrong continuation protocol");}
        public void UnsafeOnCompleted(Action step){Task.Yield().GetAwaiter().UnsafeOnCompleted(step);}
        public int GetResult()=>31;
    }

    async ValueTask NoResult()
    {
        await Task.Yield();
        ++signals;
    }

    async Task More()
    {
        Task<int>[] rewards={Task.FromResult(2),Task.FromResult(4)};
        object[] values=rewards;
        values[0]=Task.FromResult(17);
        bool wrongType=false;
        try{values[1]=Task.FromResult("different");}
        catch(ArrayTypeMismatchException){wrongType=true;}
        Check(wrongType&&rewards[0].Result==17&&rewards[1].Result==4,"reference store");
        object first=rewards[0];
        Check(first is Task&&first is Task<int>&&!(first is Task<string>),"closed task type");
        var fromList=await Task.WhenAll(new List<Task<int>>(rewards));
        Check(fromList[0]==17&&fromList[1]==4,"sequence");
        var repeated=await Task.WhenAll(rewards[0],rewards[0]);
        Check(repeated.Length==2&&repeated[1]==17,"repeated");
        Check(await new ReturnNext(13)==13,"safe completion protocol");
        Check(await new Critical()==31,"critical contract");
        var noResult=NoResult();
        await noResult;
        Check(signals==2&&noResult.IsCompletedSuccessfully,"void value task");
        Check(await default(ValueTask<int>)==0,"default integer");
        var v=new ValueTask<int>(42);
        Check(v!=new ValueTask<int>(41)&&v==new ValueTask<int>(42)&&v.GetAwaiter().GetResult()==42,"inline value");
        var pending=new TaskCompletionSource<int>();
        var wrapped=new ValueTask<int>(pending.Task);
        Check(!wrapped.IsCompleted&&wrapped.AsTask()==pending.Task,"pending value");
        pending.SetResult(29);
        Check(await wrapped.ConfigureAwait(false)==29,"configured value");
        bool duplicate=false;
        try{pending.SetResult(99);}
        catch(InvalidOperationException){duplicate=true;}
        Check(duplicate&&pending.Task.Result==29,"duplicate");
        var todo=new TaskCompletionSource<int>();
        var tasks=new Task[]{todo.Task,Task.CompletedTask};
        Check(!todo.Task.Wait(0)&&!Task.WaitAll(tasks,0)&&Task.WaitAny(tasks,0)==1,"nonblocking");
        todo.SetResult(8);
        Check(todo.Task.Wait(0)&&Task.WaitAll(tasks,0),"finished waits");
        Task.WaitAll(tasks);
        var problem=new InvalidOperationException("format");
        var nested=new AggregateException(new AggregateException(problem));
        Check(nested.GetBaseException()==problem,"root");
        Check(nested.Flatten().InnerExceptions[0]==problem,"flatten");
        var batch=new TaskCompletionSource<int>();
        batch.SetException(new Exception[]{new ArgumentException("arg"),problem});
        var both=batch.Task.Exception;
        Check(both.InnerExceptions.Count==2&&both.InnerExceptions[1]==problem,"two errors");
        bool partial=false;
        try{both.Handle(e=>e==problem);}
        catch(AggregateException e){partial=e.InnerExceptions.Count==1&&e.InnerException is ArgumentException;}
        Check(partial,"handle");
        var cancel=new CancellationToken(true);
        bool wrongCancel=false;
        try{Task.FromCanceled(CancellationToken.None);}
        catch(ArgumentOutOfRangeException){wrongCancel=true;}
        Check(wrongCancel&&Task.Delay(0,cancel).IsCanceled,"canceled zero");
        var manual=new Task<int>(()=>12);
        Check(manual.Status==TaskStatus.Created,"constructor");
        manual.RunSynchronously();
        Check(manual.Result==12&&manual.IsCompletedSuccessfully,"sync execution");
        manual.Dispose();
        var posted=Task.Run(()=>11);
        Check(await posted==11,"queued delegate");
        var composed=Task.Run(()=>Task.FromResult(14));
        Check(await composed==14,"unwrapped task");
        var ready=Task.FromResult(6);
        var continuation=ready.ContinueWith(r=>r.Result*3,TaskContinuationOptions.ExecuteSynchronously);
        Check(await continuation==18,"result continuation");
        var skipped=ready.ContinueWith(r=>-1,TaskContinuationOptions.OnlyOnFaulted);
        Check(skipped.IsCanceled,"filtered continuation");
        var worker=Task.Factory.StartNew(o=>(int)o+8,4);
        Check(await worker==12&&(int)worker.AsyncState==4,"factory state");
        var nestedTask=Task.Factory.StartNew(()=>Task.FromResult(22));
        Check(await nestedTask.Unwrap()==22,"unwrap");
        var main=Thread.CurrentThread.ManagedThreadId;
        var affinity=TaskScheduler.FromCurrentSynchronizationContext();
        var dispatched=Task.FromResult(1).ContinueWith(t=>Thread.CurrentThread.ManagedThreadId,affinity);
        Check(await dispatched==main,"context scheduler");
        var threw=Task.Run<int>(ThrowingWorker);
        bool fault=false;
        try{await threw;}
        catch(ArgumentException){fault=true;}
        Check(fault&&threw.IsFaulted,"worker fault");
        bool invoked=false,workerCanceled=false;
        var preCanceled=Task.Run(()=>{invoked=true;return 2;},cancel);
        try{await preCanceled;}
        catch(OperationCanceledException){workerCanceled=true;}
        Check(workerCanceled&&preCanceled.IsCanceled&&!invoked,"pre-canceled worker");
        var barrier=new TaskCompletionSource<int>();
        var lost=Task.WhenAny(barrier.Task,ready);
        Check(lost.Result==ready,"completed competitor");
        barrier.SetException(problem);
        Check(lost.Result==ready&&barrier.Task.Exception.InnerException==problem,"late fault");
    }

    static int ThrowingWorker()=>throw new ArgumentException("work");

    sealed class ScoreSource : IValueTaskSource<int>, IValueTaskSource
    {
        public ManualResetValueTaskSourceCore<int> core;
        public int reads,attached;
        public ValueTaskSourceOnCompletedFlags mode;
        public ValueTaskSourceStatus GetStatus(short version)=>core.GetStatus(version);
        public int GetResult(short version){++reads;return core.GetResult(version);}
        void IValueTaskSource.GetResult(short version){GetResult(version);}
        public void OnCompleted(Action<object> callback,object state,short version,ValueTaskSourceOnCompletedFlags flags)
        {
            ++attached;mode=flags;
            core.OnCompleted(callback,state,version,flags);
        }
        public ValueTask<int> Score()=>new ValueTask<int>(this,core.Version);
        public ValueTask Done()=>new ValueTask(this,core.Version);
    }

    async Task<int> ReadSource(ValueTask<int> v,bool capture)
    {
        if(capture)return await v;
        return await v.ConfigureAwait(false);
    }

    async Task Sources()
    {
        var source=new ScoreSource();
        var original=source.Score();
        Check(!original.IsCompleted&&source.core.Version==0,"initial version");
        var receive=ReadSource(original,true);
        Check(!receive.IsCompleted&&source.attached==1&&
            source.mode==ValueTaskSourceOnCompletedFlags.UseSchedulingContext,"await flags");
        source.core.SetResult(37);
        Check(await receive==37&&source.reads==1,"first use");
        source.core.Reset();
        bool stale=false;
        try{var ignored=original.IsCompleted;}
        catch(InvalidOperationException){stale=true;}
        Check(stale&&source.core.Version==1,"version mismatch");
        source.core.RunContinuationsAsynchronously=true;
        var again=ReadSource(source.Score(),false);
        Check(source.attached==2&&source.mode==ValueTaskSourceOnCompletedFlags.None,"no capture");
        source.core.SetResult(8);
        Check(await again==8&&source.reads==2,"reuse");
        source.core.Reset();
        source.core.RunContinuationsAsynchronously=false;
        var multiple=source.Score().Preserve();
        source.core.SetResult(3);
        Check(await multiple==3&&await multiple==3&&source.reads==3,"preserved result");
        source.core.Reset();
        var projected=source.Done().AsTask();
        source.core.SetResult(15);
        await projected;
        Check(projected.IsCompletedSuccessfully&&source.reads==4,"void source");
        source.core.Reset();
        source.core.SetException(new InvalidOperationException("advance"));
        var problem=source.Score();
        Check(problem.IsFaulted&&!problem.IsCompletedSuccessfully,"custom error");
        bool raised=false;
        try{await problem;}
        catch(InvalidOperationException e){raised=e.Message=="advance";}
        Check(raised&&source.reads==5,"custom error consumed");
        source.core.Reset();
        var token=new CancellationToken(true);
        source.core.SetException(new OperationCanceledException(token));
        var stopped=source.Score();
        Check(stopped.IsCanceled&&stopped.AsTask().IsCanceled,"custom cancellation");
    }

    async Awaitable<int> UnityResult(int value)
    {
        await Awaitable.NextFrameAsync();
        return value*4;
    }

    async Awaitable Signal(Awaitable source)
    {
        await source;
        ++signals;
    }

    async Awaitable EngineFrames()
    {
        var frame=Time.frameCount;
        await Awaitable.NextFrameAsync();
        Check(Time.frameCount==frame+1,"next Unity update");
        await Awaitable.MainThreadAsync();
        Check(Time.frameCount==frame+1,"main thread is synchronous");
        var fromCallback=new AwaitableCompletionSource();
        var consumer=Signal(fromCallback.Awaitable);
        Check(signals==2,"before synchronous signal");
        fromCallback.SetResult();
        Check(signals==3,"synchronous continuation");
        await consumer;
        fromCallback.Reset();
        Check(fromCallback.TrySetResult()&&!fromCallback.TrySetCanceled(),"complete once");
        await fromCallback.Awaitable;
        var count=new AwaitableCompletionSource<int>();
        Check(count.TrySetResult(41)&&!count.TrySetResult(1),"typed completion");
        Check(await count.Awaitable==41,"typed value");
        count.Reset();
        count.SetException(new ArgumentException("limit"));
        bool reported=false;
        try{await count.Awaitable;}
        catch(ArgumentException e){reported=e.Message=="limit";}
        Check(reported,"typed failure");
        count.Reset();count.SetCanceled();
        bool stopped=false;
        try{await count.Awaitable;}
        catch(OperationCanceledException){stopped=true;}
        Check(stopped,"typed cancellation");
        Check(await UnityResult(6)==24,"engine result");
        var discarded=Awaitable.NextFrameAsync();
        discarded.Cancel();
        bool aborted=false;
        try{await discarded;}
        catch(OperationCanceledException){aborted=true;}
        Check(aborted,"canceled next frame");
        using(var owner=new CancellationTokenSource()){
            var queued=Awaitable.NextFrameAsync(owner.Token);
            owner.Cancel();
            bool tokenStopped=false;
            try{await queued;}
            catch(OperationCanceledException){tokenStopped=true;}
            Check(tokenStopped,"linked cancellation");
            bool immediate=false;
            try{Awaitable.NextFrameAsync(owner.Token);}
            catch(OperationCanceledException){immediate=true;}
            Check(immediate,"pre-canceled next frame");
        }
        var asset=Resources.LoadAsync<TextAsset>("Quay/North");
        await asset;
        Check(asset.isDone&&asset.asset is TextAsset,"resource completion");
        var second=Resources.LoadAsync<TextAsset>("Quay/North");
        await Awaitable.FromAsyncOperation(second);
        Check(second.isDone&&second.asset==asset.asset,"explicit conversion");
        var start=Time.time;
        await Awaitable.WaitForSecondsAsync(.002f);
        Check(Time.time>=start,"timer");
        await Awaitable.FixedUpdateAsync();
        Check(Time.inFixedTimeStep,"fixed callback");
        var last=Time.frameCount;
        await Awaitable.EndOfFrameAsync();
        Check(Time.frameCount>=last&&!Time.inFixedTimeStep,"frame end");
    }

    async Task Verify()
    {
        int main=Thread.CurrentThread.ManagedThreadId;
        Check(SynchronizationContext.Current!=null,"main context");
        Check(Task.CompletedTask.IsCompleted&&Task.CompletedTask.Status==TaskStatus.RanToCompletion,"completed");
        var empty=Task.FromResult(0);
        Check(empty.IsCompletedSuccessfully&&!empty.IsCanceled&&!empty.IsFaulted&&empty.Result==0,"empty result");
        var done=RoundTrip("score",false);
        Check(done.IsCompleted&&await done=="score"&&cleanups==1,"synchronous path");
        int before=ticks;
        var next=RoundTrip(11,true);
        Check(!next.IsCompleted&&!next.GetAwaiter().IsCompleted,"deferred state");
        var n=await next;
        Check(n==11&&next.Result==n&&cleanups==2,"suspend and resume");
        Check(Thread.CurrentThread.ManagedThreadId==main&&ticks>=before,"main resume");
        fromUpdate=new TaskCompletionSource<int>("level");
        int frame=ticks;
        var score=WaitForReady(fromUpdate.Task);
        Check(!score.IsCompleted&&fromUpdate.Task.Status==TaskStatus.WaitingForActivation,"await source");
        Check((string)fromUpdate.Task.AsyncState=="level","caller state");
        int finalScore=await score;
        Check(finalScore==frame+3&&score.IsCompletedSuccessfully&&!fromUpdate.TrySetResult(-3),"one completion");
        var late=new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var a=WaitForReady(late.Task);
        var b=WaitForReady(late.Task);
        var group=Task.WhenAll(new[]{a,Task.FromResult(9),b});
        Check(!group.IsCompleted,"pending all");
        late.SetResult(40);
        Check(!a.IsCompleted&&!b.IsCompleted,"posted continuations");
        var all=await group;
        Check(all.Length==3&&all[0]==42&&all[1]==9&&all[2]==42,"ordered all");
        Check(Task.WhenAll(new Task[0]).IsCompleted,"empty all");
        var wait=new TaskCompletionSource<int>();
        var first=Task.WhenAny(wait.Task,Task.FromResult(28));
        var winner=await first;
        Check(winner.Result==28&&!wait.Task.IsCompleted,"already complete wins");
        var other=new TaskCompletionSource<int>();
        var pending=Task.WhenAny(wait.Task,other.Task);
        Check(!pending.IsCompleted,"pending any");
        other.SetResult(4);wait.SetResult(3);
        Check(await pending==other.Task,"first wins");
        var fast=Task.FromResult(13);
        var h=fast.GetAwaiter();
        Check(h.GetResult()==13&&h.IsCompleted,"completed awaiter");
        h.OnCompleted(()=>++signals);
        Check(signals==0,"awaiter is posted");
        await Task.Yield();
        Check(signals==1,"awaiter ran once");
        int configured=await RoundTrip(15,true).ConfigureAwait(true);
        Check(configured==15&&await fast.ConfigureAwait(false)==13,"configured");
        await Task.CompletedTask.ConfigureAwait(false);

        var err=new InvalidOperationException("value");
        var failureTask=Task.FromException<int>(err);
        Check(failureTask.IsCompleted&&!failureTask.IsCanceled&&failureTask.IsFaulted,"fault state");
        Check(failureTask.Exception.InnerException==err,"cause");
        bool original=false;
        try{await failureTask;}
        catch(InvalidOperationException ex){original=ex==err;}
        Check(original,"fault rethrow");
        bool wrapped=false;
        try{int impossible=failureTask.Result;}
        catch(AggregateException ex){wrapped=ex.InnerException==err&&ex.InnerExceptions.Count==1;}
        Check(wrapped,"fault aggregate");
        var trapped=Recover(failureTask);
        Check(await trapped==-5&&cleanups==4,"async catch finally");
        var doubleFail=Task.WhenAll(Task.FromException<int>(err),Task.FromException<int>(new ArgumentException("second")));
        Check(doubleFail.IsFaulted&&doubleFail.Exception.InnerExceptions.Count==2,"aggregate errors");
        var fault=Fails();
        bool caught=false;
        try{await fault;}
        catch(InvalidOperationException e){caught=e.Message=="chip";}
        Check(fault.IsFaulted&&caught,"after yield");
        var rejects=new TaskCompletionSource<int>();
        Check(rejects.TrySetException(err)&&!rejects.TrySetException(err)&&!rejects.TrySetCanceled(),"fault once");
        Check(rejects.Task.Exception.InnerException==err,"TCS error");
        using(var owner=new CancellationTokenSource()){
            var token=owner.Token;
            var blocked=Task.Delay(-1,token);
            Check(!blocked.IsCompleted,"infinite");
            owner.Cancel();
            bool canceled=false;
            try{await blocked;}
            catch(OperationCanceledException e){canceled=e.CancellationToken==token;}
            Check(canceled&&blocked.IsCanceled&&blocked.Exception==null,"cancel delay");
            var closed=Task.FromCanceled<int>(token);
            Check(closed.IsCompleted&&closed.Status==TaskStatus.Canceled,"from canceled");
            var canceledGroup=Task.WhenAll(Task.FromResult(4),closed);
            Check(canceledGroup.IsCanceled,"canceled group");
            var mixed=Task.WhenAll(closed,failureTask);
            Check(mixed.IsFaulted&&mixed.Exception.InnerException==err,"fault precedence");
            var abandoned=new TaskCompletionSource<int>();
            Check(abandoned.TrySetCanceled(token)&&!abandoned.TrySetResult(5)&&abandoned.Task.IsCanceled,"TCS cancellation");
        }
        Check(Task.Delay(TimeSpan.Zero).IsCompleted,"zero delay");
        var delay=Task.Delay(TimeSpan.FromMilliseconds(5));
        await delay;
        Check(delay.IsCompletedSuccessfully,"timer");
        var vt=Value(4,false);
        Check(vt.IsCompletedSuccessfully&&vt.Result==8&&await vt==8,"value sync");
        var suspended=Value(5,true);
        Check(!suspended.IsCompleted,"value pending");
        Check(await suspended.ConfigureAwait(true)==10,"value async");
        var materialized=Value(7,true).AsTask();
        Check(await materialized==14,"value as task");
        var wrappedTask=new ValueTask<int>(fast);
        Check(wrappedTask.AsTask()==fast&&await wrappedTask==13,"wrap task");
        await default(ValueTask);
        Check(default(ValueTask).IsCompletedSuccessfully,"default value");
        Check(signals==1&&cleanups==4,"completion count");
        await More();
        await EngineFrames();
        await Sources();
    }

    async void Start()
    {
        if(started)throw new InvalidOperationException("started twice");
        started=true;
        try{await Verify();}
        catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
        finally{finished=true;}
    }
}
