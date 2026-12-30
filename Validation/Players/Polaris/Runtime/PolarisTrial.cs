using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PolarisTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    int visits;
    int Probe(int fallback)
    {
        bool enabled = Debug.isDebugBuild;
        if (!enabled) return fallback;
        return GC.CollectionCount(1);
    }
    int Merge(bool first, bool change)
    {
        int route;
        if (first) { visits++; route = Debug.isDebugBuild ? 1 : 7; }
        else { visits+=2; route = Application.isEditor ? 2 : 7; }
        if (change) route = 4;
        return route==7 ? 97 : 14;
    }
    int Route(bool first)
    {
        int route;
        if (first) { visits+=3; route = Application.isEditor ? 0 : 7; }
        else { visits+=5; route = Debug.isDebugBuild ? 2 : 7; }
        return route switch {
            0=>GC.CollectionCount(0), 1=>81, 2=>82, 3=>83, 4=>84, 5=>85, 6=>86, 7=>87,
            _=>GC.CollectionCount(1)
        };
    }
    bool Active()
    {
        visits++;
        return (visits&1)==0;
    }
    static void Toggle(ref bool value) => value = !value;
    static int ThroughFinally(bool allowed)
    {
        bool active = Debug.isDebugBuild;
        try { if (allowed) return 7; }
        finally { active=true; }
        return active?9:10;
    }
    void Start()
    {
        Note(Probe(314));
        Note(Route(true)); Note(visits);
        Note(Route(false)); Note(visits);
        Check(visits==8,"Evaluation count");
        End();
        for(int i=0;i<4;i++){
            int result=Merge((i&1)!=0,i>=2);
            Note(result);Note(visits);
            Check(result==(i<2?97:14),"Conflicting inputs");
        }
        End();
        bool alternate=Debug.isDebugBuild;
        for(int i=0;i<7;i++){
            Note(alternate?4:2);
            alternate=!alternate;
        }
        bool escaped=Application.isEditor;
        Toggle(ref escaped);
        Note(escaped);
        Check(escaped&&alternate,"Escapes");
        End();
        Note(ThroughFinally(false));Note(ThroughFinally(true));
        Note(Active() & Debug.isDebugBuild); Note(visits);
        Note(Active() | Application.isPlaying); Note(visits);
        Note(Debug.isDebugBuild && Active()); Note(visits);
        Check(visits==16,"Side effects");
        End();
        complete=true;
    }
}
