using System;
using System.Threading;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;
using UnityEngine;
using UnityEngine.Events;

// A package client crosses three public protocols. The runtime must dispatch
// the library's own closed generics and interface implementations.
public sealed class SignalsTrial : PackageTrial
{
    sealed class Reader : IObserver<int>
    {
        public int value,seen,completed,failed;
        public void OnNext(int v){value=value*10+v;++seen;}
        public void OnCompleted(){++completed;}
        public void OnError(Exception error){if(error is FormatException)++failed;}
    }

    void Measure(int actual,int expected,string message)
    {
        Record(actual);
        Check(actual==expected,message);
    }

    async UniTask<int> Reward(int n)
    {
        await UniTask.DelayFrame(1+n%4);
        return n*n+1;
    }

    async void Start()
    {
        try{
            var first=new Reader();
            var second=new Reader();
            var source=new UniTaskCompletionSource<int>();
            var stream=source.Task.ToObservable();
            var off=stream.Subscribe(first);
            using(var other=stream.Subscribe(second)){
                off.Dispose();
                await UniTask.NextFrame();
                source.TrySetResult(7);
                Measure(first.seen+first.completed,0,"disposed receiver");
                Measure(second.value,7,"published value");
                Measure(second.completed,1,"completed once");
            }
            Measure(await stream.ToUniTask(),7,"late receiver");
            var failed=new Reader();
            using(var sub=UniTask.FromException<int>(new FormatException("bad value")).ToObservable().Subscribe(failed))
                Measure(failed.failed,1,"exception propagation");
            var many=UniTaskAsyncEnumerable.Range(1,4).SelectAwait(Reward).ToObservable();
            Measure(await many.ToUniTask(true),2,"first item");
            Measure(await many.ToUniTask(),17,"last item");

            var signal=new UnityEvent<int>();
            using(var gate=CancellationTokenSource.CreateLinkedTokenSource(new[]{
                this.GetCancellationTokenOnDestroy(),CancellationToken.None,destroyCancellationToken})){
                var next=signal.OnInvokeAsync(gate.Token);
                var later=signal.OnInvokeAsync(gate.Token);
                signal.Invoke(3);
                signal.Invoke(6);
                Measure(await next,3,"event snapshot A");
                Measure(await later,3,"event snapshot B");
                var waiting=signal.OnInvokeAsync(gate.Token).SuppressCancellationThrow();
                gate.Cancel();
                var canceled=await waiting;
                Measure(canceled.IsCanceled?1:0,1,"canceled listener");
                signal.Invoke(11);
            }

            var owner=new GameObject("Lifetime");
            owner.transform.SetParent(transform);
            var lifetime=owner.AddComponent<SignalsLifetime>();
            var stop=lifetime.GetCancellationTokenOnDestroy();
            Check(stop.CanBeCanceled&&!stop.IsCancellationRequested,"live object");
            int notices=0;
            using(var local=new CancellationTokenSource())
            using(var linked=CancellationTokenSource.CreateLinkedTokenSource(local.Token,stop))
            using(var subscription=linked.Token.Register(()=>++notices,false)){
                var live=UniTask.DelayFrame(120,cancellationToken:linked.Token).SuppressCancellationThrow();
                Destroy(lifetime);
                await UniTask.NextFrame();
                Check(!lifetime&&owner&&stop.IsCancellationRequested,"destroyed component");
                Measure(await live?1:0,1,"destruction cancels delay");
                local.Cancel();
                Measure(notices,1,"single linked notification");
            }
            Destroy(owner);
            var all=await UniTask.WhenAll(Reward(1),Reward(2),Reward(3),Reward(4),Reward(5),
                Reward(6),Reward(7),Reward(8),Reward(9),Reward(10),Reward(11),Reward(12),Reward(13),Reward(14),Reward(15));
            var values=new[]{all.Item1,all.Item2,all.Item3,all.Item4,all.Item5,all.Item6,all.Item7,
                all.Item8,all.Item9,all.Item10,all.Item11,all.Item12,all.Item13,all.Item14,all.Item15};
            for(int i=0;i<values.Length;i++)Measure(values[i],(i+1)*(i+1)+1,"result slot");
            var pool=new UniTaskCompletionSource<int>();
            var deferred=pool.Task;
            var race=UniTask.WhenAny(Reward(1),Reward(2),Reward(3),Reward(4),Reward(5),Reward(6),Reward(7),
                deferred,Reward(9),Reward(10),Reward(11),Reward(12),Reward(13),Reward(14),Reward(15));
            pool.TrySetResult(89);
            var winner=await race;
            Measure(winner.winArgumentIndex,7,"winning slot");
            Measure(winner.result8,89,"winning value");
            Measure(winner.result1+winner.result15,0,"pending values");
            await UniTask.DelayFrame(6);
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}

public sealed class SignalsLifetime : MonoBehaviour {}
