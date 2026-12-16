using System;
using System.Threading;
using Cysharp.Threading.Tasks;

// The observables are results, cancellation, ordering of joins, callback
// delivery and the return to the player loop. No CPU parallelism is assumed.
public sealed class DispatchTrial : PackageTrial
{
    int sum,calls;
    void Expect(int v,int want){
        Record(v);
        Check(v==want,"dispatch data");
    }
    void Add(int v){
        Interlocked.Add(ref sum,v);
        Interlocked.Increment(ref calls);
    }
    async UniTask Step(){
        await UniTask.Yield();
        Add(3);
    }
    async UniTask Step(object state){
        await UniTask.Yield();
        Add((int)state);
    }
    async UniTask<int> Value(){
        await UniTask.Yield();
        return 7;
    }
    async UniTask<int> Value(object state){
        await UniTask.Yield();
        return (int)state+9;
    }
    async UniTask<int> Square(int n){
        return await UniTask.RunOnThreadPool(()=>n*n);
    }
    int Fault(){throw new ArgumentException("dispatch failure");}
    async void Start(){
        try{
            var main=SynchronizationContext.Current;
            await UniTask.RunOnThreadPool((Action)(()=>Add(1)));
            Expect(sum,1);
            await UniTask.RunOnThreadPool((Action<object>)(o=>Add((int)o)),2);
            Expect(sum,3);
            await UniTask.RunOnThreadPool((Func<UniTask>)Step);
            Expect(sum,6);
            await UniTask.RunOnThreadPool((Func<object,UniTask>)Step,4);
            Expect(sum,10);Expect(calls,4);
            Expect(await UniTask.RunOnThreadPool(()=>15),15);
            Expect(await UniTask.RunOnThreadPool((Func<object,int>)(o=>(int)o*2),16),32);
            Expect(await UniTask.RunOnThreadPool((Func<UniTask<int>>)Value),7);
            Expect(await UniTask.RunOnThreadPool((Func<object,UniTask<int>>)Value,25),34);
            var all=new UniTask<int>[24];
            for(int i=0;i<all.Length;i++)all[i]=Square(i+2);
            var result=await UniTask.WhenAll(all);
            for(int i=0;i<all.Length;i++)Expect(result[i],(i+2)*(i+2));
            int faults=0;
            try{await UniTask.RunOnThreadPool((Func<int>)Fault);}
            catch(ArgumentException e){if(e.Message=="dispatch failure")++faults;}
            Expect(faults,1);
            using var stop=new CancellationTokenSource();
            stop.Cancel();
            try{await UniTask.RunOnThreadPool((Action)(()=>Add(100)),true,stop.Token);}
            catch(OperationCanceledException){++faults;}
            Expect(calls,4);Expect(faults,2);
            await UniTask.SwitchToThreadPool();
            Add(5);
            await UniTask.SwitchToSynchronizationContext(main);
            Expect(sum,15);Expect(calls,5);
            Check(SynchronizationContext.Current==main,"original context");
            await UniTask.SwitchToTaskPool();
            Add(6);
            await UniTask.SwitchToMainThread();
            Expect(sum,21);Expect(calls,6);
            await UniTask.NextFrame();
            Check(PlayerLoopHelper.IsMainThread,"main");
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
