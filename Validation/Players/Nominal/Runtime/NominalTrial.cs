using System;
using UnityEngine;
using Unity.Properties;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(69000)]
public sealed class NominalTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    class Numbers
    {
        public int day = 15;
        public float unit = .5f;
        public bool enabled = true;
        public byte value = 5;
    }
    void Read<T>(T input)
    {
        Note(TypeConversion.TryConvert(ref input,out bool v0)); Note(v0);
        Note(TypeConversion.TryConvert(ref input,out char v1)); Note((float)v1);
        Note(TypeConversion.TryConvert(ref input,out byte v2)); Note((float)v2);
        Note(TypeConversion.TryConvert(ref input,out sbyte v3)); Note((float)v3);
        Note(TypeConversion.TryConvert(ref input,out short v4)); Note((float)v4);
        Note(TypeConversion.TryConvert(ref input,out ushort v5)); Note((float)v5);
        Note(TypeConversion.TryConvert(ref input,out int v6)); Note((float)v6);
        Note(TypeConversion.TryConvert(ref input,out uint v7)); Note((float)v7);
        Note(TypeConversion.TryConvert(ref input,out long v8)); Note((int)v8); Note((int)(v8>>32));
        Note(TypeConversion.TryConvert(ref input,out ulong v9)); Note((int)v9); Note((int)(v9>>32));
        Note(TypeConversion.TryConvert(ref input,out float v10)); Note((float)v10);
        Note(TypeConversion.TryConvert(ref input,out double v11)); Note((float)v11);
        Note(TypeConversion.TryConvert(ref input,out string v12)); Note((v12==null?-1:v12.Length)); Note(v12==null||v12.Length==0?0:(int)v12[0]);
    }
    void Start()
    {
        Read(true); Read('A'); End();
        Read((byte)205); Read((sbyte)-31); End();
        Read((short)-253); Read((ushort)65432); End();
        Read(-3); Read(uint.MaxValue); End();
        Read(-4250L); Read(0xFFFFFFFFFFFFFFEFUL); End();
        Read(-4.25f); Read(-300.125); End();
        Read("-1.6"); Read("no"); Read("0"); Read((string)null); End();
        Read("9223372036854775807"); Read("18446744073709551614"); Read("1.45e2"); End();
        var numbers=new Numbers();
        Note(PropertyContainer.TrySetValue(ref numbers,"value",300)); Note(numbers.value);
        Note(PropertyContainer.TrySetValue(ref numbers,"unit","bad")); Note(numbers.unit);
        Note(PropertyContainer.TrySetValue(ref numbers,"day","-23.75")); Note(numbers.day);
        Note(PropertyContainer.TryGetValue(ref numbers,"enabled",out string text)); Note(text=="true");
        Note(PropertyContainer.TryGetValue(ref numbers,"day",out byte numeric)); Note(numeric);
        Note(PropertyContainer.TrySetValue(ref numbers,"enabled","0")); Note(numbers.enabled);
        Check(count>300,"Matrix");
        End(); complete=true;
    }
}
