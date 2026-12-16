using System;
using System.Threading;
using System.Threading.Tasks;
using Cysharp.Threading.Tasks;
using Unity.Collections;
using Unity.Jobs;
using UnityEngine;
using UnityEngine.Rendering;

// A job prepares structured input. The game awaits requests through the
// installed package, through Unity and through standard Task continuations.
public sealed class PipelineTrial : PackageTrial
{
    struct Fill : IJobParallelFor
    {
        public NativeArray<int> data;
        public int delta;
        public void Execute(int i){data[i]=i*i+delta;}
    }
    NativeArray<int> work,output;
    ComputeBuffer storage;
    void Equal(int value,int expected){
        Check(value==expected,"pipeline data");
        Record(value);
    }
    async UniTask FillAndUpload(int delta,bool wait){
        var handle=new Fill{data=work,delta=delta}.Schedule(work.Length,8);
        if(wait)await handle.WaitAsync(PlayerLoopTiming.Update);
        else await handle.ToUniTask(PlayerLoopTiming.PreLateUpdate);
        Check(handle.IsCompleted,"job");
        handle.Complete();
        storage.SetData(work);
    }
    async Task<int> Total(int delta){
        await Awaitable.NextFrameAsync().AsUniTask();
        await FillAndUpload(delta,false);
        var r=await AsyncGPUReadback.Request(storage).ToUniTask(PlayerLoopTiming.Update);
        Check(r.done&&!r.hasError,"native readback");
        var data=r.GetData<int>();
        int sum=0;
        for(int i=0;i<data.Length;i++){Equal(data[i],i*i+delta);sum+=data[i];}
        return sum;
    }
    async void Start(){
        try{
            work=new NativeArray<int>(32,Allocator.Persistent);
            output=new NativeArray<int>(32,Allocator.Persistent);
            storage=new ComputeBuffer(32,4);
            Equal(await Total(17).AsUniTask(),10960);
            await FillAndUpload(-12,true).AsTask();
            using var token=new CancellationTokenSource();
            var transfer=AsyncGPUReadback.RequestIntoNativeArray(ref output,storage,48,20);
            var ready=await transfer.WithCancellation(token.Token);
            Equal(ready.layerDataSize,48);
            for(int i=0;i<12;i++)Equal(output[i],(i+5)*(i+5)-12);
            await FillAndUpload(9,false);
            var r=await AsyncGPUReadback.RequestAsync(storage,28,4).AsUniTask();
            Equal(r.width,28);
            var last=r.GetData<int>();
            for(int i=0;i<7;i++)Equal(last[i],(i+1)*(i+1)+9);
            var cancellation=AsyncGPUReadback.Request(storage);
            token.Cancel();
            int caught=0;
            try{await cancellation.WithCancellation(token.Token);}
            catch(OperationCanceledException){++caught;}
            cancellation.WaitForCompletion();
            Equal(caught,1);
            Equal(await Total(3).AsUniTask(),10512);
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
        finally{
            storage?.Release();
            if(output.IsCreated)output.Dispose();
            if(work.IsCreated)work.Dispose();
        }
    }
}
