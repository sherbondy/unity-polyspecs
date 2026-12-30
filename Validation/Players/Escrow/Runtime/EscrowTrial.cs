using System;
using UnityEngine;
using System.Collections.Generic;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading.Tasks;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class EscrowTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    // Only the issuer and sequence identify a purchase. The description
    // can change when a confirmation arrives in another language.
    readonly struct Ticket : IEquatable<Ticket>
    {
        public readonly int issuer, sequence;
        public readonly string label;
        public Ticket(int issuer, int sequence, string label)
        {
            this.issuer=issuer;
            this.sequence=sequence;
            this.label=label;
        }
        bool IEquatable<Ticket>.Equals(Ticket other) => issuer==other.issuer && sequence==other.sequence;
        public override bool Equals(object obj) => obj is Ticket other && ((IEquatable<Ticket>)this).Equals(other);
        public override int GetHashCode() => issuer*31+sequence;
    }
    static bool Same<T>(IEquatable<T> key, T value) => key.Equals(value);

    // A manually driven operation can be resumed by an external editor
    // or a command queue. It completes one Task for any number of observers.
    sealed class Order : IAsyncStateMachine
    {
        AsyncTaskMethodBuilder completion;
        readonly EscrowTrial owner;
        readonly Task gate;
        readonly Ticket key;
        readonly int amount;
        bool ended;
        public Order(EscrowTrial owner,Task gate,Ticket key,int amount)
        {
            this.owner=owner; this.gate=gate; this.key=key; this.amount=amount;
            completion=AsyncTaskMethodBuilder.Create();
            SetStateMachine(this);
        }
        public Task Pending => completion.Task;
        public void SetStateMachine(IAsyncStateMachine target) => completion.SetStateMachine(target);
        public void MoveNext()
        {
            if(ended||!gate.IsCompleted)return;
            ended=true;
            try
            {
                gate.GetAwaiter().GetResult();
                owner.Apply(key,amount);
                completion.SetResult();
            }
            catch(Exception e) { completion.SetException(e); }
        }
    }

    Dictionary<Ticket,Tuple<int,string>> ledger;
    Action<Ticket,int,string> changed;
    StringBuilder line;
    int balance,signals,last;
    bool closed;

    void Apply(Ticket key,int amount)
    {
        if(closed)throw new ObjectDisposedException("Ledger");
        if(ledger.ContainsKey(key))return;
        line.Clear();
        line.Append(key.label,1,key.label.Length-2).Insert(0,"#");
        var info=new Tuple<int,string>(amount,line.ToString());
        ledger.Add(key,info);
        balance+=info.Item1;
        changed?.Invoke(key,info.Item1,info.Item2);
    }
    void Read(Ticket key,int value,string caption)
    {
        ++signals;
        last=last*31+value;
        Check(ledger[key].Item2==caption&&value==ledger[key].Item1,"committed before notification");
    }
    void Verify(Order command,Task observer)
    {
        Note(command.Pending==observer); Note(observer.IsCompleted);
        Note(observer.IsFaulted); Note(observer.IsCanceled);
        Note(ledger.Count); Note(balance); Note(signals); Note(last);
        Check(observer==command.Pending,"one completion source");
        End();
    }
    ValueTask<int> Price(Ticket key) => new ValueTask<int>(ledger[key].Item1);
    void Start()
    {
        ledger=new Dictionary<Ticket,Tuple<int,string>>();
        line=new StringBuilder(9);
        balance=300;
        changed+=Read;
        var a=new Ticket(3,12,"[券🛟]");
        var b=new Ticket(3,12,"[Buoy]");
        var c=new Ticket(5,12,"[Sail]");
        Check(Same(a,b)&&!Same(b,c),"explicit closed value contract");
        Note(Same(a,b)); Note(Same<int>(42,42)); Note(Same<string>("wind","wind")); End();
        var decision=new TaskCompletionSource<bool>();
        var spend=new Order(this,decision.Task,a,-50);
        Task first=spend.Pending;
        spend.MoveNext();
        Verify(spend,first);
        decision.SetResult(true);
        spend.MoveNext(); spend.MoveNext();
        Check(first.IsCompleted&&!first.IsFaulted&&balance==250&&signals==1,"charge only once");
        Check(ledger[b].Item2=="#券🛟","preserve receipt text");
        Note(ledger[b].Item2.Length); Note(Price(b).GetAwaiter().GetResult());
        Verify(spend,first);
        var duplicate=new Order(this,Task.CompletedTask,b,-90);
        Task second=duplicate.Pending;
        duplicate.MoveNext();
        Verify(duplicate,second);
        var retry=new Order(this,Task.FromException(new InvalidOperationException("timeout")),c,90);
        var failed=retry.Pending;
        retry.MoveNext();
        bool original=false;
        try{failed.GetAwaiter().GetResult();}catch(InvalidOperationException e){original=e.Message=="timeout";}
        Check(original&&ledger.Count==1,"failed order can retry"); Note(original);
        Verify(retry,failed);
        var refund=new Order(this,Task.CompletedTask,c,50);
        var paid=refund.Pending;
        refund.MoveNext();
        Check(balance==300&&signals==2,"refund");Verify(refund,paid);
        closed=true;
        var hold=new Order(this,Task.CompletedTask,c,10);
        var denied=hold.Pending;
        hold.MoveNext();
        bool disposed=false;
        try{denied.GetAwaiter().GetResult();}catch(ObjectDisposedException e){disposed=e.ObjectName=="Ledger";}
        Check(disposed,"disposed ledger");Note(disposed);
        Verify(hold,denied);
        bool assigned=false;
        try{hold.SetStateMachine(spend);}catch(InvalidOperationException){assigned=true;}
        Check(assigned,"do not retarget a builder");Note(assigned); End();
        changed-=Read;
        closed=false;
        var bonus=new Order(this,Task.CompletedTask,new Ticket(1,1,"[Moon]"),18);
        var sent=bonus.Pending;
        bonus.MoveNext();
        Check(balance==318&&signals==2,"unsubscribe");
        Verify(bonus,sent);
        complete=true;
    }
}
