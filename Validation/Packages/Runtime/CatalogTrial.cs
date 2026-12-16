using System;
using System.Collections.Generic;
using System.Linq;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;
using Query=Cysharp.Threading.Tasks.Linq.UniTaskAsyncEnumerable;

// Build an inventory from overlapping drops, join to prices and publish
// rolling windows through the installed asynchronous LINQ implementation.
public sealed class CatalogTrial : PackageTrial
{
    sealed class SameSlot : IEqualityComparer<int>
    {
        public bool Equals(int a,int b)=>a%5==b%5;
        public int GetHashCode(int a)=>a%5%2;
    }
    void Measure(int actual,int expected){
        Record(actual);
        Check(actual==expected,"expected "+expected+" got "+actual+" at "+count);
    }
    void Cursors(){
        var list=new List<int>{7,8,9};
        var left=list.GetEnumerator();
        Measure(left.Current,0);
        Check(left.MoveNext(),"first");
        var right=left;
        IEnumerator<int> boxed=left;
        System.Collections.IEnumerator untyped=boxed;
        Check(left.MoveNext()&&left.MoveNext(),"last");
        Measure(left.Current,9);
        Measure(right.Current,7);
        Check(boxed.MoveNext(),"boxed move");
        Measure((int)untyped.Current,8);
        Measure(right.Current,7);
        untyped.Reset();
        Measure(boxed.Current,0);
        bool invalid=false;
        try{var early=untyped.Current;}
        catch(InvalidOperationException){invalid=true;}
        Measure(invalid?1:0,1);
        Check(untyped.MoveNext(),"restart");
        Measure(boxed.Current,7);
        list[0]=19;
        Measure(boxed.Current,7);
        invalid=false;
        try{untyped.MoveNext();}
        catch(InvalidOperationException){invalid=true;}
        Measure(invalid?1:0,1);
        boxed.Dispose();
        var queue=new Queue<float>();
        queue.Enqueue(3f);queue.Enqueue(4f);
        var direct=queue.GetEnumerator();
        System.Collections.IEnumerator cursor=direct;
        Check(cursor.MoveNext(),"queue");
        Measure(cursor.Current is float?1:0,1);
        Measure((int)(float)cursor.Current,3);
        Check(direct.MoveNext()&&direct.MoveNext(),"queue last");
        Measure((int)direct.Current,4);
        Measure((int)(float)cursor.Current,3);
    }
    async UniTask Sort(){
        var input=Query.Range(1,12).Concat(Query.Range(8,9));
        var ordered=await input.Distinct().OrderBy(x=>(x-1)%4).ThenByDescending(x=>x).ToArrayAsync();
        Measure(ordered.Length,16);
        for(int i=0;i<ordered.Length;i++)Measure(ordered[i],13+i/4-4*(i%4));
        var buckets=await input.Distinct(new SameSlot()).ToArrayAsync();
        Measure(buckets.Length,5);
        for(int i=0;i<buckets.Length;i++)Measure(buckets[i],i+1);
        var reverse=await Query.Range(1,12).SkipLast(3).TakeLast(5).Reverse().ToArrayAsync();
        Measure(reverse.Length,5);
        for(int i=0;i<reverse.Length;i++)Measure(reverse[i],9-i);
        var union=Query.Range(1,6).Union(Query.Range(4,5));
        Measure(await union.SequenceEqualAsync(Query.Range(1,8))?1:0,1);
    }
    async UniTask Aggregate(){
        var prices=await Query.Range(0,4).ToDictionaryAsync(n=>n,n=>2*n+3);
        var stock=Query.Range(1,12);
        var lookup=await stock.ToLookupAsync(n=>n%4);
        Measure(lookup.Count,4);
        for(int k=0;k<4;k++){
            Measure(prices[k],2*k+3);
            Measure(lookup[k].Count(),3);
            Measure(lookup[k].Sum(),k==0?24:12+k*3);
        }
        var joined=await stock.Join(Query.Range(0,4),n=>n%4,n=>n,
            (n,k)=>n*prices[k]).ToArrayAsync();
        Measure(joined.Length,12);
        for(int i=0;i<joined.Length;i++)Measure(joined[i],(i+1)*(2*((i+1)%4)+3));
        var groups=await stock.GroupBy(n=>n%4).ToArrayAsync();
        Measure(groups.Length,4);
        foreach(var g in groups)Measure(g.Sum(),g.Key==0?24:12+3*g.Key);
        var offers=await stock.Zip(Query.Range(4,8),(a,b)=>a*b).ToArrayAsync();
        Measure(offers.Length,8);
        for(int i=0;i<offers.Length;i++)Measure(offers[i],(i+1)*(i+4));
    }
    async UniTask Windows(){
        var rows=await Query.Range(1,13).Buffer(4,3).ToArrayAsync();
        Measure(rows.Length,5);
        for(int i=0;i<rows.Length;i++){
            var row=rows[i];
            Measure(row.Count,i==4?1:4);
            for(int j=0;j<row.Count;j++)Measure(row[j],3*i+j+1);
        }
    }
    async void Start(){
        try{
            Cursors();
            await Sort();
            await UniTask.NextFrame();
            await Aggregate();
            await UniTask.NextFrame();
            await Windows();
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
