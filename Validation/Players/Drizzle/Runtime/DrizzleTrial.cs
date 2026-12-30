using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;
using System.Collections.Generic;
using System.Threading;
using System.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DrizzleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    static IUniTaskAsyncEnumerable<int> Sales() =>
        new[]{3,1,1,4,4,7,9,0,9,2,2,8}.ToUniTaskAsyncEnumerable();
    static IUniTaskAsyncEnumerable<decimal> Prices() =>
        new[]{3.75m,.5m,2.25m,1.50m,0.125m}.ToUniTaskAsyncEnumerable();

    void Row(IEnumerable<int> stream)
    {
        int n=0;
        foreach(var value in stream){Note(value);n++;}
        Note(n);
    }
    void Money(decimal v)
    {
        foreach(int b in decimal.GetBits(v))Note(b);
        Note((float)v);
    }
    async UniTask Bill()
    {
        var unique=await Sales().DistinctUntilChanged().ToArrayAsync();
        Row(unique);
        var yielded=await Sales().Where(x=>x>1).Distinct().SelectAwait(x=>UniTask.FromResult(x*3)).ToArrayAsync();
        Row(yielded);
        Check(unique.Length==9 && yielded.Length==6,"order changes");
        End();

        decimal total=await Prices().SumAsync();
        decimal avg=await Prices().AverageAsync();
        decimal low=await Prices().MinAsync();
        decimal high=await Prices().MaxAsync();
        Money(total); Money(avg); Money(low); Money(high);
        Check(total==8.125m && avg==1.625m && low==.125m && high==3.75m,"pricing");
        End();

        var ranked=await Sales().OrderBy(x=>x%3).ThenByDescending(x=>x).ToArrayAsync();
        Row(ranked);
        Check(ranked.Length==12&&ranked[0]==9&&ranked[11]==2,"leaderboard");
        End();

        var leaders=await Sales().Intersect(new[]{0,1,3,7,8}.ToUniTaskAsyncEnumerable()).Concat(Sales().Except(new[]{2,3,4,7}.ToUniTaskAsyncEnumerable())).ToListAsync();
        Row(leaders);
        Check(leaders.Count==9,"set merge");
        End();

        var groups=await Sales().GroupBy(i=>i%3).ToArrayAsync();
        Note(groups.Length);
        foreach(var g in groups){Note(g.Key);Row(g);Note(g.Sum());}
        Check(groups.Length==3,"departments");
        End();

        var lookup=await Sales().Distinct().ToDictionaryAsync(x=>x,x=>x*x);
        Note(lookup.Count); Note(lookup[0]); Note(lookup[7]);
        bool duplicate=false;
        try { await Sales().ToDictionaryAsync(x=>x); }
        catch(ArgumentException) { duplicate=true; }
        Note(duplicate); Check(duplicate&&lookup.Count==8,"inventory keys");
        End();

        using(var stop=new CancellationTokenSource())
        {
            var held=new UniTaskCompletionSource<int>();
            var result=held.Task.AttachExternalCancellation(stop.Token);
            stop.Cancel();
            bool cancelled=false;
            try { await result; }
            catch(OperationCanceledException e){ cancelled=e.CancellationToken==stop.Token; }
            Note(cancelled); Note(held.TrySetResult(5));
            Check(cancelled,"caller can distinguish cancellation");
        }
        End();

        var records=await Sales().Skip(2).Take(6).Buffer(4).ToListAsync();
        foreach(var group in records)Row(group);
        var zero=await UniTaskAsyncEnumerable.Empty<int>().DefaultIfEmpty(9).FirstAsync();
        Note(zero); Check(records.Count==2&&zero==9,"batches after cancellation");
        End();
        complete=true;
    }
    void Start() => Bill().GetAwaiter().GetResult();
}
