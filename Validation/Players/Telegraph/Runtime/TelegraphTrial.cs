using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using Cysharp.Threading.Tasks.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TelegraphTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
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

    void Start() {
        var gate=new UniTaskCompletionSource<int>();
        var ring=UniTask.WhenEach(gate.Task,UniTask.FromResult(18),UniTask.FromResult(-7)).GetAsyncEnumerator();
        Check(ring.MoveNextAsync().GetAwaiter().GetResult(),"first");
        Note(ring.Current.Result);
        Check(ring.MoveNextAsync().GetAwaiter().GetResult(),"second");
        Note(ring.Current.Result);
        ring.DisposeAsync().GetAwaiter().GetResult();
        Note(gate.TrySetResult(21)); End();

        var core=new UniTaskCompletionSourceCore<int>();
        int callbacks=0;
        core.TrySetResult(38);
        core.OnCompleted(o=>callbacks+=(int)o,3,core.Version);
        Note(callbacks);Note(core.GetResult(core.Version));core.Reset();
        core.OnCompleted(o=>callbacks+=(int)o,5,core.Version);
        try{core.OnCompleted(o=>callbacks=0,null,core.Version);Note(false);}catch(InvalidOperationException){Note(true);}
        Note(core.TrySetResult(64));Note(core.GetResult(core.Version));Note(callbacks);End();

        var cause=new ApplicationException("dropped");
        Exception closed=new ChannelClosedException("closed",cause);
        Note(closed.InnerException==cause);Note(closed.Message=="closed");
        Note(closed.GetBaseException()==cause); Note(closed is InvalidOperationException);
        try{throw closed;}catch(InvalidOperationException caught){Note(caught.InnerException==cause);}
        End();

        var q=Channel.CreateSingleConsumerUnbounded<int>();
        var ready=q.Reader.WaitToReadAsync();
        q.Writer.Complete();
        Note(!ready.GetAwaiter().GetResult());
        try{q.Writer.Complete();Note(false);}catch(ChannelClosedException){Note(true);}
        try{q.Reader.ReadAsync().GetAwaiter().GetResult();Note(false);}catch(ChannelClosedException){Note(true);}
        End();

        var stream=UniTaskAsyncEnumerable.Range(5,6).Queue().GetAsyncEnumerator();
        Note(stream.MoveNextAsync().GetAwaiter().GetResult());
        Note(stream.Current);stream.DisposeAsync().GetAwaiter().GetResult(); End();complete=true;
    }
}
