using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

// Observe work ordering through synchronization primitives. This checks
// completion and data flow, independently of operating system thread IDs.
public sealed class CooperationTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[4096];
    readonly AsyncLocal<int> local=new AsyncLocal<int>();
    int changes;
    void Equal(int actual,int expected){
        samples[count++]=actual;
        if(actual!=expected)throw new Exception("Cooperation "+checks+" got "+actual+" wanted "+expected);
        checks++;
    }
    void Flag(bool actual,bool expected=true)=>Equal(actual?1:0,expected?1:0);
    TaskCompletionSource<int> Source()=>new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
    async Task<int> ThroughTask(int input){
        local.Value=input;
        await Task.Yield();
        int child=await Task.Run(()=>{int v=local.Value;local.Value=91;return v;});
        return child+local.Value;
    }
    async Task Queues(){
        local.Value=11;
        var a=Source();
        Flag(ThreadPool.QueueUserWorkItem(o=>a.SetResult(local.Value+(int)o),5));
        Equal(await a.Task,16);
        var b=Source();
        Flag(ThreadPool.UnsafeQueueUserWorkItem(o=>b.SetResult(local.Value+(int)o),6));
        Equal(await b.Task,6);
        var c=Source();
        Flag(ThreadPool.QueueUserWorkItem((int n)=>c.SetResult(local.Value+n),7,true));
        Equal(await c.Task,18);
        var d=Source();
        using(ExecutionContext.SuppressFlow()){
            Flag(ExecutionContext.IsFlowSuppressed());
            Flag(ThreadPool.QueueUserWorkItem(_=>d.SetResult(local.Value)));
        }
        Flag(ExecutionContext.IsFlowSuppressed(),false);
        Equal(await d.Task,0);
        var saved=ExecutionContext.Capture();
        local.Value=15;
        int restored=-1;
        ExecutionContext.Run(saved,state=>{restored=local.Value+(int)state;local.Value=19;},3);
        Equal(restored,14);Equal(local.Value,15);
        Equal(await ThroughTask(17),34);
        Equal(local.Value,15);
        var cancel=new CancellationTokenSource();
        var signal=cancel.Token.WaitHandle;
        Flag(signal.WaitOne(0),false);
        int callback=0;
        using(var ticket=cancel.Token.Register(o=>callback=local.Value+(int)o,7)){
            local.Value=9;
            cancel.Cancel();
            Flag(signal.WaitOne(0));
            Equal(callback,22);Equal(local.Value,9);
        }
        cancel.Dispose();
        var watched=new AsyncLocal<int>(e=>{if(!e.ThreadContextChanged)changes+=e.CurrentValue-e.PreviousValue;});
        watched.Value=4;watched.Value=7;Equal(changes,7);
    }
    void Gates(){
        using var once=new AutoResetEvent(false);
        using var many=new ManualResetEvent(false);
        using var signal=new EventWaitHandle(false,EventResetMode.AutoReset);
        var waits=new WaitHandle[]{once,many,signal};
        Equal(WaitHandle.WaitAny(waits,0),WaitHandle.WaitTimeout);
        Flag(once.Set());Flag(signal.Set());
        Flag(WaitHandle.WaitAll(waits,TimeSpan.Zero),false);
        Equal(WaitHandle.WaitAny(waits,0,true),0);
        Equal(WaitHandle.WaitAny(waits,TimeSpan.Zero),2);
        Flag(many.Set());
        Flag(many.WaitOne());Flag(many.WaitOne(TimeSpan.Zero,false));
        Flag(WaitHandle.SignalAndWait(once,many,0,false));
        Flag(signal.Set());
        Flag(WaitHandle.WaitAll(waits,0,false));
        Flag(many.Reset());Flag(once.WaitOne(0),false);
        using var sem=new Semaphore(1,3);
        Flag(sem.WaitOne(0));Flag(sem.WaitOne(0),false);
        Equal(sem.Release(2),0);Equal(sem.Release(),2);
        try{sem.Release();Flag(false);}catch(SemaphoreFullException){Flag(true);}
        using var mutex=new Mutex(true);
        Flag(mutex.WaitOne(0));mutex.ReleaseMutex();mutex.ReleaseMutex();
        using var slim=new ManualResetEventSlim(false,10);
        Equal(slim.SpinCount,10);Flag(slim.IsSet,false);Flag(slim.Wait(0),false);
        slim.Set();slim.Wait();Flag(slim.WaitHandle.WaitOne(0));
        slim.Reset();Flag(slim.IsSet,false);
        using var counter=new CountdownEvent(3);
        Equal(counter.InitialCount,3);counter.AddCount();
        Flag(counter.TryAddCount(2));Equal(counter.CurrentCount,6);
        Flag(counter.Signal(4),false);Flag(counter.Wait(TimeSpan.Zero),false);
        Flag(counter.Signal(),false);Flag(counter.Signal());Flag(counter.IsSet);
        Flag(counter.TryAddCount(),false);Flag(counter.WaitHandle.WaitOne(0));
        counter.Reset(2);Equal(counter.CurrentCount,2);
        counter.Signal();counter.Reset();Equal(counter.CurrentCount,2);
    }
    async Task Limit(){
        using var sem=new SemaphoreSlim(1,2);
        Flag(sem.AvailableWaitHandle.WaitOne(0));
        await sem.WaitAsync();Equal(sem.CurrentCount,0);
        Flag(sem.Wait(0),false);Flag(await sem.WaitAsync(TimeSpan.Zero),false);
        var waiting=sem.WaitAsync(10000);
        Flag(waiting.IsCompleted,false);
        using var cancel=new CancellationTokenSource();
        var canceled=sem.WaitAsync(cancel.Token);
        cancel.Cancel();
        try{await canceled;Flag(false);}catch(OperationCanceledException){Flag(true);}
        Equal(sem.Release(),0);Flag(await waiting);
        Flag(sem.AvailableWaitHandle.WaitOne(0),false);
        Equal(sem.Release(2),0);
        Flag(await sem.WaitAsync(0,CancellationToken.None));sem.Wait();
        Flag(await sem.WaitAsync(1),false);
        Equal(sem.CurrentCount,0);
    }
    static async Task<bool> Signaled(WaitHandle handle){
        for(int i=0;i<120;i++){
            if(handle.WaitOne(0))return true;
            await Task.Delay(2);
        }
        return handle.WaitOne(0);
    }
    async Task Signal(){
        using var gate=new AutoResetEvent(false);
        local.Value=31;
        var a=Source();
        var q=ThreadPool.RegisterWaitForSingleObject(gate,(state,timeout)=>a.TrySetResult(timeout?-1:local.Value+(int)state),8,TimeSpan.FromSeconds(5),true);
        gate.Set();
        Equal(await a.Task,39);
        q.Unregister(null);
        var b=Source();
        var p=ThreadPool.UnsafeRegisterWaitForSingleObject(gate,(state,timeout)=>b.TrySetResult(timeout?local.Value+(int)state:-1),18,2,true);
        Equal(await b.Task,18);
        p.Unregister(null);
        var ignored=Source();
        var ticket=ThreadPool.RegisterWaitForSingleObject(gate,(state,timeout)=>ignored.TrySetResult(1),null,5000,false);
        using var stopped=new ManualResetEvent(false);
        Flag(ticket.Unregister(stopped));
        Flag(await Signaled(stopped));
        Flag(ignored.Task.IsCompleted,false);
        var c=Source();
        using(var clock=new Timer(o=>c.TrySetResult((int)o),27,Timeout.Infinite,Timeout.Infinite)){
            Flag(clock.Change(TimeSpan.Zero,Timeout.InfiniteTimeSpan));
            Equal(await c.Task,27);
        }
        using var done=new AutoResetEvent(false);
        var timer=new Timer(_=>ignored.TrySetResult(2));
        Flag(timer.Change(5000L,0L));
        Flag(timer.Dispose(done));
        Flag(await Signaled(done));Flag(ignored.Task.IsCompleted,false);
        var last=new Timer(_=>ignored.TrySetResult(3),null,5000u,0u);
        await last.DisposeAsync();
    }
    async void Start(){
        try{
            Gates();
            local.Value=65;
            await Queues();
            Equal(local.Value,65);
            await Limit();
            await Signal();
            Equal(local.Value,65);
            complete=true;
        }catch(Exception ex){failure=ex.GetType().Name+" "+ex.Message;}
    }
}
