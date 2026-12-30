using System;
using UnityEngine;
using System.Collections.Generic;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WatchTrial : MonoBehaviour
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

    public class Tool{}
    void Start() {
        var t=typeof(List<int>);
        var u=t.GetNestedType("Enumerator");
        Check(u!=null,"nested enumerator");
        foreach(var name in new[]{"Enumerator",".Enumerator","Collections.Generic.Enumerator","System.Collections.Generic.Enumerator","System.Collections.Generic+Enumerator","System.Collections.Generic.List`1+Enumerator","Unknown.Enumerator"," Enumerator","Enumerator "})Note(t.GetNestedType(name)==u);
        End();
        foreach(var name in new[]{"Tool",".Tool","WatchTrial.Tool","WatchTrial+Tool","","tool","System.Tool"})Note(typeof(WatchTrial).GetNestedType(name)==typeof(Tool));
        End();
        const BindingFlags opts=BindingFlags.IgnoreCase | BindingFlags.Public;
        foreach(var name in new[]{"enumerator",".enumerator","SYSTEM.COLLECTIONS.GENERIC.ENUMERATOR","System.Collections.Generic.enumerator","system.collections.generic.Enumerator","System.Collections.Generic.ENUMERATOR","Unknown.enumerator"})Note(t.GetNestedType(name,opts)==u);
        End();
        foreach(var name in new[]{"Enumerator","enumerator","System.Collections.Generic.Enumerator","system.collections.generic.Enumerator","System.Collections.Generic.en*","E*","*.Enumerator"}) {
            Note(t.GetMember(name,MemberTypes.NestedType,BindingFlags.Public).Length);
            Note(t.GetMember(name,MemberTypes.NestedType,opts).Length);
        }
        End(); complete=true;
    }
}
