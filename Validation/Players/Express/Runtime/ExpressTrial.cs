using System;
using UnityEngine;
using System.Collections.Generic;
using System.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ExpressTrial : MonoBehaviour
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

    static TimeSpan T(long i)=>TimeSpan.FromTicks(i);
    static IEnumerable<TimeSpan> Times()=>new[]{
        T(10),T(-11),T(1L<<54),T((1L<<54)+1),T(-11),T(10),T(0),T(120),T(150),T(120),T(150)
    };
    static IEnumerable<decimal> Price()=>new[]{0m,1.2m,3.0m,1.200m,3.00m,0.0000m,1.20m};
    void Stamp(long n) {
        Note(n>>48); Note((n>>32)&65535); Note((n>>16)&65535); Note(n&65535);
    }
    void Bill(decimal n) {
        foreach(var b in decimal.GetBits(n)){Note(b>>16);Note(b&65535);}
    }
    void Timetable() {
        var durations=Times().Distinct().OrderBy(x=>x).ToArray();
        Note(durations.Length);
        foreach(var v in durations)Stamp(v.Ticks);
        Check(durations.Length==7,"stops"); End();
        var reverse=Times().OrderByDescending(x=>x).Skip(1).Take(5).ToList();
        foreach(var stop in reverse)Stamp(stop.Ticks);End();
        var groups=Price().GroupBy(x=>x).ToArray();
        Note(groups.Length);
        foreach(var t in groups){Bill(t.Key);Note(t.Count());Bill(t.Sum());}
        Check(groups.Length==3,"prices");End();
        var prices=Price().Distinct().OrderByDescending(x=>x).ToList();
        foreach(var n in prices)Bill(n);
        Note(prices.Count);End();
        var start=new Guid("a4000001-0010-0040-2020-1234567890ab");
        var end=new Guid("aa000001-0010-0040-2020-1234567890ab");
        var ids=new[]{end,start,Guid.Empty,end,Guid.Empty}.Distinct().OrderBy(x=>x).ToArray();
        foreach(var id in ids){Note(id==Guid.Empty);Note(id==start);Note(id==end);}
        Check(ids.Length==3,"ids");End();
        var clock=Times().Except(new[]{T(-11),T(120),T(0)}).ToList();
        foreach(var v in clock)Stamp(v.Ticks);Note(clock.Count);End();
        var pending=new TimeSpan?[]{T(150),null,T(11),T(10),null,T(11)}.Distinct().OrderBy(x=>x).ToList();
        foreach(var t in pending){Note(t.HasValue);Stamp(t.GetValueOrDefault().Ticks);}
        Note(pending.Count);End();
        var x0=new DateTimeOffset(2026,3,7,0,0,0,TimeSpan.Zero);
        var instants=new[]{x0.ToOffset(TimeSpan.FromHours(-5)),x0,x0.AddHours(-2),x0.AddHours(1)}.Distinct().OrderBy(x=>x).ToArray();
        foreach(var t in instants){Stamp(t.UtcTicks);Note(t.Offset.TotalHours==0);}
        Check(instants.Length==3,"equal instants");
        End(); complete=true;
    }
    void Start() => Timetable();
}
