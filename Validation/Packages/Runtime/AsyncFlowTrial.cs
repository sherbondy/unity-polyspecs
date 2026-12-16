using System;
using System.Threading;
using System.Threading.Tasks;
using Cysharp.Threading.Tasks;
using UnityEngine;

// Cross the public awaiter boundary in both directions. No implementation
// details or player-loop drivers are supplied by the test.
public sealed class AsyncFlowTrial : PackageTrial
{
    int frames;
    int exits;

    void Update(){++frames;}

    async UniTask<int> Cost(int v)
    {
        try{
            await Task.Yield();
            await UniTask.NextFrame();
            return v*3;
        }finally{++exits;}
    }

    async Task<int> Convert(int n)
    {
        int a=await Cost(n);
        return a+2;
    }

    async ValueTask<int> Archive(int n)
    {
        await UniTask.Yield(PlayerLoopTiming.LastUpdate);
        return await Convert(n);
    }

    async Awaitable<int> Invoice(int n)
    {
        int coins=await Archive(n);
        await UniTask.Yield(PlayerLoopTiming.PostLateUpdate);
        return coins+7;
    }

    async UniTask<int> Raise()
    {
        await UniTask.NextFrame();
        throw new ArgumentException("undelivered");
    }

    async UniTask Pause(CancellationToken token)
    {
        try{await UniTask.DelayFrame(200,cancellationToken:token);}finally{++exits;}
    }

    void Measure(int found,int expected,string reason)
    {
        Record(found);
        Check(found==expected,reason);
    }

    async void Start()
    {
        try{
            int clock=frames;
            var amount=await Task.FromResult(4).AsUniTask();
            Measure(amount,4,"immediate Task");
            var back=await UniTask.FromResult(12).AsTask();
            Measure(back,12,"immediate UniTask");
            var gate=new TaskCompletionSource<int>();
            var receive=gate.Task.AsUniTask();
            Check(receive.Status==UniTaskStatus.Pending,"pending conversion");
            gate.SetResult(17);
            Measure(await receive,17,"deferred Task");
            var reverse=new UniTaskCompletionSource<int>();
            var deferred=reverse.Task.AsTask();
            Check(!deferred.IsCompleted,"pending Task");
            reverse.TrySetResult(9);
            Measure(await deferred,9,"deferred UniTask");
            var list=await Task.WhenAll(Convert(3),Cost(1).AsTask(),Convert(5));
            Measure(list.Length,3,"length");
            Measure(list[0],11,"first");
            Measure(list[1],3,"second");
            Measure(list[2],17,"third");
            Measure(await Archive(4),14,"value builder");
            Measure(await Invoice(6),27,"Unity builder");
            var mixed=await UniTask.WhenAll(Convert(10).AsUniTask(),Cost(12));
            Measure(mixed.Item1,32,"mixed Task");
            Measure(mixed.Item2,36,"mixed UniTask");
            await Task.CompletedTask.AsUniTask();
            await UniTask.NextFrame().AsTask();
            Check(frames>clock,"frame progression");
            int faults=0,canceled=0;
            try{await Raise().AsTask();}
            catch(ArgumentException e){if(e.Message=="undelivered")++faults;}
            try{await Task.FromException<int>(new InvalidOperationException("unpaid")).AsUniTask();}
            catch(InvalidOperationException e){if(e.Message=="unpaid")++faults;}
            Measure(faults,2,"fault handoff");
            using(var stop=new CancellationTokenSource()){
                var work=Pause(stop.Token).AsTask();
                await UniTask.NextFrame();
                stop.Cancel();
                try{await work;}catch(OperationCanceledException){++canceled;}
                // This library's AsTask forwards the cancellation exception
                // with SetException. Preserve both the fault state and cause.
                Check(work.IsFaulted&&!work.IsCanceled&&work.Exception.InnerException is OperationCanceledException,
                    "forwarded cancellation exception");
                var ended=Task.FromCanceled<int>(stop.Token).AsUniTask();
                try{await ended;}catch(OperationCanceledException){++canceled;}
            }
            Measure(canceled,2,"cancellation");
            Measure(exits,8,"finally");
            Finish();
        }catch(Exception e){
            failure=e.GetType().Name+" "+e.Message;
            complete=true;
        }
    }
}
