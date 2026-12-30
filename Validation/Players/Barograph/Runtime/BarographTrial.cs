using System;
using UnityEngine;
using System.Runtime.InteropServices;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BarographTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[128];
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

    // The path is deliberately absent. A real CLR player must raise
    // DllNotFoundException, never run a fabricated sensor implementation.
    [DllImport("/__polyspecs_absent__/GaugeProbe.dylib", EntryPoint="read_gauge")]
    static extern int ReadGauge(int channel);

    static int calls;
    static int Channel()
    {
        calls++;
        return 2;
    }
    static int Lower(int channel) => ReadGauge(channel);
    static int Upper(int channel) => Lower(channel + 1);
    static int Route(int code)
    {
        try
        {
            return code == 0 ? Upper(2) : ReadGauge(code);
        }
        catch (DllNotFoundException)
        {
            return 33;
        }
    }

    void Start()
    {
        calls=0;
        int n=0;
        try { n=ReadGauge(0); }
        catch (EntryPointNotFoundException) { n=1; }
        catch (DllNotFoundException) { n=2; }
        catch (System.Exception) { n=3; }
        Note(n);
        Check(n==2,"Wrong exception type");
        End();

        Note(Route(0));
        Note(Route(3));
        Check(Route(0)==33,"Wrapper call");
        End();

        n=0;
        try {
            try { n=Lower(0); }
            catch (System.ArithmeticException) { n=4; }
        }
        catch (System.TypeLoadException) { n=5; }
        Note(n);
        Check(n==5,"Base exception type");
        End();

        n=0;
        try { n=ReadGauge(Channel()); }
        catch (System.SystemException) { n=calls; }
        Note(calls);
        Note(n);
        Check(calls==1&&n==1,"Argument evaluated once");
        End();

        n=0;
        try {
            try { n=Upper(2); }
            finally { calls+=4; }
        } catch (System.Exception e) { n=e is DllNotFoundException?6:7; }
        Note(calls);
        Note(n);
        Check(calls==5&&n==6,"Finally unwinds through fallback");
        End();

        n=0;
        try { n=Upper(1); }
        catch (System.TypeLoadException e) { n=e is System.Exception?8:9; }
        Note(n);
        Check(n==8,"Typed catch");
        complete=true;
        End();
    }
}
