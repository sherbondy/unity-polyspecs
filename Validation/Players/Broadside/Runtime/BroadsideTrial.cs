using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using System.Threading.Tasks;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BroadsideTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    int resumes;

    static UniTask<T> Ready<T>(T value) => UniTask.FromResult(value);

    async UniTask<int> Collect(UniTask<int> stock, UniTask<string> key)
    {
        var items=await UniTask.WhenAll(stock,key,Ready(4.5f),Ready(false),Ready(2L),Ready((short)8),Ready('r'));
        ++resumes;
        Note(items.Item1); Note(items.Item2=="deck"); Note(items.Item3); Note(items.Item4);
        Note(items.Item5); Note(items.Item6); Note((int)items.Item7);
        return items.Item1+items.Item6;
    }

    async UniTask<int> Review(UniTask<int> round)
    {
        var payout=await round.AsTask().ConfigureAwait(false);
        var recheck=await Task.FromResult(payout*2).ConfigureAwait(true);
        await Task.CompletedTask.ConfigureAwait(false);
        ++resumes;
        return recheck;
    }

    void Start()
    {
        var trio=UniTask.WhenAll(Ready(4),Ready("a"),Ready(9f)).GetAwaiter().GetResult();
        var bundle=UniTask.WhenAll(Ready(3L),Ready(0.75f),Ready(true),Ready(5)).GetAwaiter().GetResult();
        Note(trio.Item1); Note(trio.Item2.Length); Note(trio.Item3);
        Note(bundle.Item1); Note(bundle.Item2); Note(bundle.Item3); Note(bundle.Item4);
        Check(trio.Item1+trio.Item3==13 && bundle.Item3,"completed results");
        End();

        var a=new UniTaskCompletionSource<int>();
        var b=new UniTaskCompletionSource<string>();
        var work=Collect(a.Task,b.Task);
        Note((int)work.Status); Note(b.TrySetResult("deck")); Note(resumes);
        Note(a.TrySetResult(21)); Note(a.TrySetResult(22)); Note(resumes);
        int score=work.GetAwaiter().GetResult();
        Note(score);
        Check(resumes==1 && score==29,"late results");
        End();

        var north=new UniTaskCompletionSource<int>();
        var east=new UniTaskCompletionSource<float>();
        var south=new UniTaskCompletionSource<string>();
        var west=new UniTaskCompletionSource<bool>();
        var race=UniTask.WhenAny(north.Task,east.Task,south.Task,west.Task);
        Note((int)race.Status); Note(south.TrySetResult("finish"));
        var win=race.GetAwaiter().GetResult();
        Note(win.winArgumentIndex); Note(win.result1); Note(win.result2);
        Note(win.result3=="finish"); Note(win.result4);
        Note(north.TrySetResult(8)); Note(east.TrySetResult(11)); Note(west.TrySetResult(true));
        Check(win.winArgumentIndex==2 && !win.result4,"race ordering");
        End();

        var load=new UniTaskCompletionSource<int>();
        var failed=UniTask.WhenAll(Ready(2),Ready('n'),load.Task,Ready(true),Ready(11),Ready(8L));
        Note((int)failed.Status); Note(load.TrySetException(new InvalidOperationException("closed")));
        Note((int)failed.Status);
        bool recovered=false;
        try { failed.GetAwaiter().GetResult(); }
        catch(InvalidOperationException ex){ recovered=ex.Message=="closed"; }
        Note(recovered); Check(recovered,"exception identity");
        End();

        using(var stop=new CancellationTokenSource())
        {
            var pending=new UniTaskCompletionSource<int>();
            var stalled=pending.Task.AttachExternalCancellation(stop.Token).SuppressCancellationThrow();
            Note((int)stalled.Status); stop.Cancel(); Note((int)stalled.Status);
            var outcome=stalled.GetAwaiter().GetResult();
            Note(outcome.IsCanceled); Note(outcome.Result); Note(pending.TrySetResult(7));
            Check(outcome.IsCanceled && outcome.Result==0,"detached cancellation");
        }
        End();

        var result=Review(Ready(score));
        Note((int)result.Status); Note(result.GetAwaiter().GetResult()); Note(resumes);
        Check(resumes==2,"review count");
        End();
        complete=true;
    }
}
