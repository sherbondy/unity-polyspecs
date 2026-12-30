using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AlmanacTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[29];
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

    enum Priority : short { North=-39, West=22 }
    enum Count : ulong { Hi=0xf000000000000005UL, Lo=10UL }
    void Inspect<T>(T a,T b)
    {
        var eq=EqualityComparer<T>.Default;
        var cmp=Comparer<T>.Default;
        Check(ReferenceEquals(EqualityComparer<T>.Default,eq)&&ReferenceEquals(Comparer<T>.Default,cmp),"Identity");
        var hash=eq.GetHashCode(a);
        Note(hash>>16); Note(hash&65535);
        Note(eq.Equals(a,b));
        Note(eq.Equals(a,a));
        Note(eq.Equals(b,a));
        var back=eq.GetHashCode(b);
        Note(back>>16);Note(back&65535);
        try{
            Note(cmp.Compare(a,b));
            Note(cmp.Compare(b,a));
            Note(cmp.Compare(a,a));
        }catch(ArgumentException){
            Note(-9999); Note(-9999); Note(-9999);
        }
        var values=new HashSet<T>();
        Note(values.Add(a));Note(values.Add(b));Note(values.Contains(a));Note(values.Contains(b));
        Note(values.Count);
        End();
    }
    void Start() {
        Inspect((byte)241,(byte)11);
        Inspect((sbyte)-6,(sbyte)61);
        Inspect('R','v');
        Inspect((short)-145,(short)30000);
        Inspect((ushort)63800,(ushort)123);
        Inspect(-1131242,0);
        Inspect(0xfd000010U,0x01000010U);
        Inspect(-10000342L,-3L);
        Inspect((100000000000000001L),100000000000000002L);
        Inspect((1UL<<63)+3UL,530UL);
        Inspect(true,false);
        Inspect(1.5f,3.75f);
        Inspect(float.NaN,-5000f);
        Inspect(double.NaN,double.NaN);
        Inspect(-12.3456d,890d);
        Inspect(0d,-0d);
        Inspect(Priority.North,Priority.West);
        Inspect(Count.Hi,Count.Lo);
        Inspect(TimeSpan.FromTicks(9182),TimeSpan.Zero);
        Inspect(TimeSpan.FromTicks(-1),TimeSpan.FromTicks(long.MinValue));
        Inspect(new DateTime(2026,3,7,0,0,0,DateTimeKind.Local),new DateTime(2026,3,7,0,0,0,DateTimeKind.Utc));
        Inspect(new DateTimeOffset(2026,3,7,3,0,0,TimeSpan.FromHours(3)),new DateTimeOffset(2026,3,7,0,0,0,TimeSpan.Zero));
        Inspect(new Guid("00000000-0000-0000-0000-0123456789ab"),Guid.Empty);
        Inspect(1.200m,1.2m);
        Inspect(3.5m,4.25m);
        Inspect((int?)90,(int?)null);
        Inspect((short?)(-13),(short?)21);
        Inspect((TimeSpan?)null,(TimeSpan?)null);
        Inspect((TimeSpan?)TimeSpan.FromTicks(-7),(TimeSpan?)TimeSpan.Zero);
        complete=true;
    }
}
