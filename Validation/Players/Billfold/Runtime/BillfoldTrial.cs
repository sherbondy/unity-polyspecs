using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BillfoldTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[20];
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

    enum MaterialType:uint { Red=0xf0000000U, Blue=13U }
    readonly struct Serial : IEquatable<Serial>{
        readonly int value;
        public Serial(int n){ value=n; }
        public bool Equals(Serial other)=>value%10==other.value%10;
        public override bool Equals(object obj)=>obj is Serial other && value==other.value;
        public override int GetHashCode()=>value%10;
    }
    readonly struct SimpleID{
        readonly int value;
        public SimpleID(int v){ value=v;}
        public bool Equals<U>(U other)=>false;
        public int GetHashCode<U>()=>4;
    }
    class Street{
        readonly int id;
        public Street(int x){ id=x; }
        public override bool Equals(object obj)=>obj is Street s&&id==s.id;
        public override int GetHashCode()=>id;
    }
    struct Token<T>{
        readonly T value;
        public Token(T y){value=y;}
    }
    struct Pairing<T,U>{
        readonly T left;
        readonly U right;
        public Pairing(T a,U b){left=a;right=b;}
    }
    struct Millisecond{
        public TimeSpan stamp;
        public DateTime time;
        public Guid id;
        public DateTimeOffset absolute;
        public decimal weight;
        public long tick;
        public ulong n;
        public char ch;
    }
    struct Recipe{
        public Vector3 position;
        public Quaternion spin;
        public Color tint;
        public Rect clip;
        public Plane plane;
        public Bounds bounds;
    }
    void Pair<T>(T a,T b)where T:struct{
        object u=a,v=b;
        var cmp=EqualityComparer<T>.Default;
        Note(cmp.Equals(a,b));Note(a.Equals(b));Note(u.Equals(v));Note(object.Equals(a,b));
        Note(cmp.GetHashCode(a)==a.GetHashCode());
        Note(u.GetHashCode()==a.GetHashCode());
        if(cmp.Equals(a,b))Check(cmp.GetHashCode(a)==cmp.GetHashCode(b),"hash invariant");
        var set=new HashSet<T>(); Note(set.Add(a));Note(set.Contains(b));Note(set.Add(b));Note(set.Count);
        var boxes=new HashSet<object>();Note(boxes.Add(u)); Note(boxes.Contains(v));Note(boxes.Add(v));Note(boxes.Count);
        var d=new Dictionary<T,int>{[a]=37,[b]=24};Note(d.Count);Note(d[a]);Note(d[b]);End();
    }
    void Start(){
        Pair(new Serial(5),new Serial(15));
        Pair(new Token<Serial>(new Serial(5)),new Token<Serial>(new Serial(15)));
        Pair(new Token<Street>(new Street(13)),new Token<Street>(new Street(13)));
        Pair(new Token<Token<Street>>(new Token<Street>(new Street(13))),new Token<Token<Street>>(new Token<Street>(new Street(13))));
        Pair(new Token<int?>(null),default);
        Pair(new Token<int?>(null),new Token<int?>(0));
        Pair(new Token<uint?>(0xf0000002U),new Token<uint?>(0xf0000002U));
        Pair(new Token<Serial?>(new Serial(4)),new Token<Serial?>(new Serial(14)));
        Pair(new Token<decimal>(0.00m),default);
        Pair(new Token<TimeSpan>(TimeSpan.Zero),default);
        Pair(new Token<DateTimeOffset>(DateTimeOffset.MinValue),default);
        Pair(new Token<long>(long.MinValue),new Token<long>(long.MinValue));
        Pair(new Token<ulong>(ulong.MaxValue),new Token<ulong>(ulong.MaxValue));
        Pair(new Token<MaterialType>(MaterialType.Red),new Token<MaterialType>(MaterialType.Red));
        Pair(new Token<object>(MaterialType.Red),new Token<object>((uint)MaterialType.Red));
        Pair(new Pairing<Serial,Street>(new Serial(4),new Street(6)),new Pairing<Serial,Street>(new Serial(4),new Street(6)));
        Pair(new Millisecond{stamp=TimeSpan.Zero,time=DateTime.MinValue,id=Guid.Empty,absolute=DateTimeOffset.MinValue,weight=0.0m,tick=0L,n=0UL,ch=(char)0},default);
        Pair(new Recipe{position=Vector3.zero,spin=new Quaternion(0,0,0,0),tint=Color.clear,clip=new Rect(0,0,0,0),plane=default,bounds=default},default);
        Pair(new SimpleID(6),new SimpleID(6));
        Pair(new SimpleID(6),new SimpleID(4));
        complete=true;
    }
}
