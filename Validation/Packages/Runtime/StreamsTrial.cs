using System;
using System.Collections.Generic;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;

// A consumer of both BCL and library streams. The original compiler-generated
// state machines own cancellation, iterator disposal and exception handling.
public sealed class StreamsTrial : PackageTrial
{
    int started,exits,yields,converted;

    async UniTask<int> Scale(int n)
    {
        await UniTask.NextFrame();
        ++converted;
        return n*n;
    }

    async IAsyncEnumerable<int> Stream(int n,bool fault=false,
        [EnumeratorCancellation]CancellationToken token=default)
    {
        ++started;
        try{
            for(int i=1;i<=n;++i){
                token.ThrowIfCancellationRequested();
                var x=await Scale(i);
                if(fault&&i==3)throw new FormatException("bad record");
                ++yields;
                yield return x;
            }
        }finally{
            await Task.Yield();
            ++exits;
        }
    }

    void Measure(int v,int expected,string label)
    {
        Record(v);Check(v==expected,label);
    }

    async Task<int> Read(IAsyncEnumerable<int> input)
    {
        int sum=0;
        await foreach(int x in input)sum+=x;
        return sum;
    }

    async void Start()
    {
        try{
            var series=Stream(5);
            Measure(started,0,"eager stream");
            Measure(await Read(series),55,"all records");
            Measure(exits,1,"normal disposal");
            int part=0;
            await foreach(int x in series.ConfigureAwait(false)){
                part+=x;
                if(x==4)break;
            }
            Measure(part,5,"repeat with break");
            Measure(exits,2,"await disposal");
            int canceled=0;
            using(var outer=new CancellationTokenSource())
            using(var inner=new CancellationTokenSource()){
                var feed=Stream(10,false,outer.Token).WithCancellation(inner.Token).ConfigureAwait(true);
                try{
                    await foreach(var n in feed)if(n==9)inner.Cancel();
                }catch(OperationCanceledException){++canceled;}
                Check(!outer.IsCancellationRequested,"linked token source");
                try{
                    await foreach(var n in series.ConfigureAwait(true).WithCancellation(inner.Token))++canceled;
                }catch(OperationCanceledException){++canceled;}
            }
            Measure(canceled,2,"canceled streams");
            Measure(exits,4,"cancellation disposal");
            int failure=0;
            try{await Read(Stream(4,true));}
            catch(FormatException e){if(e.Message=="bad record")++failure;}
            Measure(failure,1,"fault propagation");
            Measure(exits,5,"fault disposal");
            IAsyncEnumerator<int> cursor=Stream(3).GetAsyncEnumerator();
            await using(cursor.ConfigureAwait(false)){
                Check(await cursor.MoveNextAsync(),"manual move");
                Measure(cursor.Current,1,"manual item");
            }
            Measure(exits,6,"manual async dispose");
            Measure(started,6,"start count");
            Measure(yields,13,"yield count");
            Measure(converted,14,"invocation count");
            var squares=UniTaskAsyncEnumerable.Range(1,9)
                .Where(x=>(x&1)==0).SelectAwait(Scale);
            Measure(await squares.SumAsync(),120,"async query");
            Measure(converted,18,"selector count");
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
