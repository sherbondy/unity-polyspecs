using System;
using UnityEngine;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class EmblemTrial : MonoBehaviour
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

    class Crate<T>
    {
        [Flags]
        public enum Seal : long { Missing = -1, None = 0, Paper = 4, Metal = 1L << 37, Label = 4 }
        public enum Price : ushort { Low = 10, High = 65000 }
        public enum Lock : ulong { Open = 1, Key = 1UL << 63 }
    }
    void Inspect(Type t)
    {
        Note(t.IsEnum); Note(t.ContainsGenericParameters);
        var names = t.GetEnumNames();
        Note(names.Length);
        foreach (var name in names) { Note(name.Length); Note(t.IsEnumDefined(name)); }
        try { Note(t.GetEnumValues().Length); }
        catch (NotSupportedException) { Note(-1); }
        try { Note(Enum.GetValues(t).Length); }
        catch (NotSupportedException) { Note(-1); }
        Note(t.GetGenericArguments().Length);
        Check(names.Length > 0, "enum declarations");
    }
    void Start()
    {
        var c = typeof(Crate<int>);
        var t = c.GetNestedType("Seal", BindingFlags.Public);
        Inspect(t);
        Check(t.ContainsGenericParameters, "expected a definition");
        Note(t == typeof(Crate<>.Seal)); Note(t != typeof(Crate<int>.Seal));
        End();
        Note(Enum.GetName(t, -1L) == "Missing");
        Note(Enum.GetName(t, 4L) == "Paper");
        Note(Enum.GetName(t, 1L << 37) == "Metal");
        Note(t.IsEnumDefined(4L)); Note(t.GetEnumUnderlyingType() == typeof(long));
        Inspect(c.GetNestedType("Price"));
        End();
        var key = c.GetNestedType("Lock");
        Inspect(key);
        Note(Enum.GetName(key, 1UL << 63) == "Key");
        Note(key.IsEnumDefined(1UL << 63));
        End();
        Inspect(typeof(Crate<string>.Seal));
        Inspect(typeof(Crate<bool>.Price));
        Inspect(typeof(Crate<bool>.Lock));
        Note((Crate<string>.Seal.Metal | Crate<string>.Seal.Paper).ToString().Length);
        End();
        complete=true;
    }
}
