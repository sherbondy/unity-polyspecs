using System;
using UnityEngine;
using System.Reflection;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MonasteryTrial : MonoBehaviour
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

    void See(Type owner){
        BindingFlags flags=BindingFlags.Public | BindingFlags.NonPublic;
        var a=owner.GetNestedTypes(flags);
        Note(a.Length);Note(owner.GetNestedTypes().Length);
        foreach(var t in a){
            Note(t.Name.Length);
            Note(t.DeclaringType==owner);
            Note(t.IsNestedPublic);Note(t.IsNestedPrivate);
            Note(t.IsGenericTypeDefinition);
            Note(t.Assembly==owner.Assembly);
            Note(t.Namespace==owner.Namespace);
            Note(owner.GetNestedType(t.Name,flags)==t);
            Note(owner.GetNestedType(t.Namespace+"."+t.Name,flags)==t);
            Note(owner.GetNestedType(t.FullName,flags)==t);
            Note(t.GetGenericArguments().Length);
        }
    }
    void Start() {
        See(typeof(List<int>));See(typeof(List<>));See(typeof(Dictionary<int,string>));See(typeof(Dictionary<,>));See(typeof(String)); End();
        var e=typeof(List<int>).GetNestedType("Enumerator");
        Check(e!=null,"generic");Note(e==typeof(List<int>.Enumerator).GetGenericTypeDefinition());
        Note(e.MakeGenericType(typeof(int))==typeof(List<int>.Enumerator));
        See(typeof(Dictionary<string,int>.KeyCollection)); See(typeof(Dictionary<string,int>.ValueCollection)); End();
        See(typeof(uint[])); See(typeof(ushort).MakeByRefType());See(typeof(int).MakeArrayType(2)); End();
        See(typeof(IList<>)); See(typeof(IEnumerable<int>)); See(typeof(StringComparison)); End();
        complete=true;
    }
}
