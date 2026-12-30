using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BoroughTrial : MonoBehaviour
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

    struct Ticket : IComparable {
        public int n;
        public int CompareTo(object other) => other is Ticket x ? n-x.n : -30;
        public override int GetHashCode()=>n*13;
    }
    sealed class Route : IComparable<Route>, IComparable {
        public int n;
        int IComparable<Route>.CompareTo(Route other)=>n-other.n;
        int IComparable.CompareTo(object other)=>((Route)other).n-n;
    }
    struct Gate : IComparable<Gate>, IEquatable<Gate> {
        public int n;
        int IComparable<Gate>.CompareTo(Gate other)=>n-other.n;
        public bool Equals(Gate other)=>n%3==other.n%3;
        public override int GetHashCode()=>n%3;
    }
    sealed class Reverse : IComparer<Gate?>,IEqualityComparer<Gate?> {
        public int Compare(Gate? a,Gate? b)=>b.GetValueOrDefault().n-a.GetValueOrDefault().n;
        public bool Equals(Gate? a,Gate? b)=>Compare(a,b)==0;
        public int GetHashCode(Gate? a)=>a.GetValueOrDefault().n;
    }
    void Pair<T>(T a,T b){
        var c=Comparer<T>.Default;
        var eq=EqualityComparer<T>.Default;
        try{ Note(c.Compare(a,b)); }catch(ArgumentException){Note(-250);}
        try{ Note(c.Compare(b,a)); }catch(ArgumentException){Note(-250);}
        Note(eq.Equals(a,b));
        Note(eq.Equals(b,a));
        Note(eq.GetHashCode(a)==eq.GetHashCode(b));
        Note(ReferenceEquals(Comparer<T>.Default,c));
    }
    void Start() {
        var t=new Ticket{n=8};var s=new Ticket{n=16};
        Pair(t,s);Pair<object>(t,s);
        var bus=new Route{n=3};var car=new Route{n=5};Pair<IComparable>(bus,car);
        Pair<object>(bus,car);Pair(bus,car);Pair(bus,null);End();
        var a=new Gate{n=8};var b=new Gate{n=11};Pair(a,b);
        Pair<object>(a,b);Pair<IComparable<Gate>>(a,b);End();
        Pair<object>((byte)202,(byte)10);Pair<object>(12,13L);
        Pair<object>(TimeSpan.FromTicks(3),TimeSpan.FromTicks(9));
        Pair<object>(1.20m,1.2000m);Pair<object>(2.5m,2.4m);
        Pair<object>(new DateTime(2026,1,1),new DateTime(2026,1,2));End();
        Pair<Gate?>(a,b);Pair<Gate?>(a,null);Pair<Ticket?>(t,s);End();
        var numbers=new List<Gate?> { b,null,a,a };
        bool sorted=false;
        try{numbers.Sort();sorted=true;}catch(Exception){}
        Note(sorted); foreach(var g in numbers)Note(g.GetValueOrDefault().n);
        numbers.Sort(new Reverse());
        foreach(var g in numbers)Note(g.GetValueOrDefault().n);End();
        var keys=new HashSet<Gate?>{a,b,null,a};
        Note(keys.Count);Note(keys.Remove(b));Note(keys.Contains(a));
        var keyed=new HashSet<Gate?>(new Reverse()){a,b,null,a};
        Note(keyed.Count);Note(keyed.Remove(b));Note(keyed.Contains(a));End();
        Comparison<Ticket> order=(l,r)=>r.n-l.n;
        var rev=Comparer<Ticket>.Create(order);Check(rev!=null,"comparer");
        Note(rev.Compare(t,s)); Note(rev.Compare(s,t));
        End(); complete=true;
    }
}
