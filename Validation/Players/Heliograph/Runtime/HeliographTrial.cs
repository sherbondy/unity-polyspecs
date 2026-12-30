using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;
using System.Collections.Generic;
using System.Threading;
using System.Linq;
using System.Reflection;
using System.Text;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HeliographTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    sealed class Bonus {
        public int streak;
    }
    int total;
    int disposed;
    async UniTask<int> Settle(CancellationToken token){
        await token.WaitUntilCanceled();
        return total+5;
    }
    sealed class Lifetime : IDisposable{
        readonly Action close;
        public Lifetime(Action done){close=done;}
        public void Dispose()=>close();
    }
    static void Label(Type t, StringBuilder b){
        typeof(TaskTracker).GetMethod("TypeBeautify",BindingFlags.Static|BindingFlags.NonPublic)
            .Invoke(null,new object[]{t,b});
    }
    void Start() {
        int count=0;
        Note(TaskTracker.CheckAndResetDirty());
        TaskTracker.ForEachActiveTask((id,label,status,date,text)=>count++);
        Note(count);
        var source=new CancellationTokenSource();
        var token=source.Token;
        var stream=UniTaskAsyncEnumerable.Never<int>().GetAsyncEnumerator(token);
        var pending=stream.MoveNextAsync();
        Check(pending.Status==UniTaskStatus.Pending,"never ready");
        Note(pending.Status==UniTaskStatus.Pending); Note(stream.Current); End();
        var dispose=new Lifetime(()=>disposed+=3);dispose.AddTo(token);
        var remove=token.RegisterWithoutCaptureExecutionContext(()=>total-=2);
        var active=token.RegisterWithoutCaptureExecutionContext(()=>total+=15);
        var bonus=new Bonus{streak=4};
        token.RegisterWithoutCaptureExecutionContext(v=>total+=((Bonus)v).streak,bonus);
        var waiting=Settle(token);
        var (notice,registration)=token.ToUniTask();
        remove.Dispose(); Note(waiting.Status==UniTaskStatus.Pending);
        Note(notice.Status==UniTaskStatus.Pending); Note(total);Note(disposed);
        Note(ExecutionContext.IsFlowSuppressed());End();
        source.Cancel();
        Note(total); Note(disposed);
        Note(pending.Status==UniTaskStatus.Canceled);
        bool signaled=false;
        try{pending.GetAwaiter().GetResult();}catch(OperationCanceledException e){signaled=e.CancellationToken==token;}
        Check(signaled,"cancellation source"); Note(signaled);
        Note(waiting.GetAwaiter().GetResult()); Note(notice.Status==UniTaskStatus.Succeeded);
        notice.GetAwaiter().GetResult();End();
        registration.Dispose(); active.Dispose(); remove.Dispose();
        source.Cancel(); Note(total);Note(disposed);
        var immediate=Settle(token);Note(immediate.GetAwaiter().GetResult());
        var (canceled,late)=token.ToUniTask();
        Note(canceled.Status==UniTaskStatus.Canceled);late.Dispose();
        Note(stream.DisposeAsync().Status==UniTaskStatus.Succeeded);
        Note(ExecutionContext.IsFlowSuppressed()); End();
        var monitor=UniTaskAsyncEnumerable.EveryValueChanged(bonus,v=>v.streak);
        var weak=new WeakReference<Bonus>(bonus,false);
        Note(monitor!=null); Note(weak.TryGetTarget(out var read));Note(ReferenceEquals(bonus,read));
        read.streak+=7;Note(bonus.streak);weak.SetTarget(null);
        Note(weak.TryGetTarget(out read));Note(read==null);End();
        var title=new StringBuilder();Label(typeof(Dictionary<string,List<int>>),title);
        Note(title.Length); Note(title.ToString()=="Dictionary<String, List<Int32>>");
        title.Clear();Label(typeof(Bonus),title);Note(title.ToString().EndsWith(".Bonus"));End();
        var labels=new List<int>();
        TaskTracker.ForEachActiveTask((id,name,status,time,trace)=>labels.Add(id));
        Note(labels.Count);Note(TaskTracker.CheckAndResetDirty()); Note(disposed);
        source.Dispose();End();
        complete=true;
    }
}
