using System;
using UnityEngine;
using System.Collections.Generic;
using System.Collections;
using System.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TurntableTrial : MonoBehaviour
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

    enum Width:uint { Short=1, Long=uint.MaxValue }
    static uint Named(uint x)=>uint.Parse(x.ToString());
    void Row<T>(T a,T b){
        var eq=EqualityComparer<T>.Default;
        var cmp=Comparer<T>.Default;
        var x=eq.GetHashCode(a);
        Note(x>>16);Note(x&65535);
        Note(eq.Equals(a,b));Note(eq.GetHashCode(a)==eq.GetHashCode(b));
        Note(cmp.Compare(a,b));Note(cmp.Compare(b,a));
        Note(object.Equals(a,b));Note(a.GetHashCode()==b.GetHashCode());
        Note(a.GetHashCode()==x);
        var map=new Dictionary<T,int> { [a]=1,[b]=2 };
        Note(map.Count); Note(map[a]); Note(map[b]);Note(map.ContainsKey(a)); Note(map.ContainsKey(b));
        Check(map.ContainsKey(a),"present");
    }
    void Start() {
        Row(uint.MaxValue,Named(uint.MaxValue));
        Row(Width.Long,(Width)Named(uint.MaxValue));
        Row('ç','ê'); Row('ø','ø');
        Row((int)-12345,0);
        End();
        Row(ulong.MaxValue,1UL); Row(1UL,ulong.MaxValue);
        Row(TimeSpan.MaxValue, TimeSpan.MinValue);
        Row(12.345m,12.34500m);
        Row(new DateTime(2026,1,1),new DateTime(2026,1,1,0,0,0,DateTimeKind.Local));End();
        Row<ushort?>(91,39); Row<TimeSpan?>(TimeSpan.MaxValue,TimeSpan.Zero);End();
        var a=(value:1.2m,at:TimeSpan.FromTicks(3));
        var b=(value:1.20m,at:TimeSpan.FromTicks(3));
        var orders=new Dictionary<(decimal,TimeSpan),int>{[a]=10,[b]=12};
        Note(a.Equals(b));Note(orders.Count);Note(orders[a]);Note(orders[b]); Note(a.CompareTo(b));
        End();
        var whole=new SortedDictionary<decimal,int>{{2.00m,20},{-4.1m,4},{1.0m,10}};
        whole[1.000m]++;
        Note(whole.Count);
        foreach(var p in whole){Note((float)p.Key);Note(p.Value);}
        End();
        var big=TimeSpan.FromTicks((1L<<54)+3L);
        var times=new SortedSet<TimeSpan>{big-TimeSpan.FromTicks(1),big,TimeSpan.MaxValue,TimeSpan.MinValue,TimeSpan.Zero};
        Note(times.Count);
        foreach(var span in times){Note(span>TimeSpan.Zero);Note(span<TimeSpan.Zero);Note(span==big);}
        Note(times.Remove(big));Note(times.Count);End();
        IComparer comparer=Comparer<int>.Default;
        IEqualityComparer equal=EqualityComparer<int>.Default;
        Note(comparer.Compare(null,4)); Note(comparer.Compare(1,null)); Note(comparer.Compare(null,null));
        Note(equal.Equals(null,null)); Note(equal.Equals(null,1)); Note(equal.GetHashCode(null));
        int faults=0;
        try{comparer.Compare("a",1);}catch(ArgumentException){faults++;}
        try{equal.Equals(12f,12);}catch(ArgumentException){faults++;}
        try{equal.GetHashCode("str");}catch(ArgumentException){faults++;}
        Note(faults);End();
        object same=1.200m;
        Note(same.Equals(1.2m));Note(same.GetHashCode()==1.20000m.GetHashCode());
        Note(((IComparable)same).CompareTo(1.20m));
        Note(((IComparable)(object)(byte)246).CompareTo((byte)6));
        End(); complete=true;
    }
}
