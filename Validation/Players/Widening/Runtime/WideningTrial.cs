using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WideningTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    void Start()
    {
        uint[] values={ 0u,42u,0x7fffffffu,0x80000000u,0xfffffffeu,0xffffffffu };
        foreach(uint bits in values){
            float positive=bits;
            float negative=(int)bits;
            Note(positive); Note(negative);
            Note(positive>=0); Note(negative<0);
        }
        Check(values.Length==6,"Single"); End();

        foreach(uint bits in values){
            double positive=bits;
            double negative=(int)bits;
            Note((float)(positive-negative)); Note(positive==negative);
            Note((float)positive); Note((float)negative);
        }
        Check(values[4]!=0,"Double"); End();

        foreach(uint bits in values){
            long unsignedWide=bits;
            long signedWide=(int)bits;
            Note((float)unsignedWide); Note((float)signedWide);
            Note(signedWide>=0); Note(signedWide==unsignedWide);
            Note((float)(unsignedWide-signedWide));
        }
        Check(values[0]==0,"Long"); End();

        foreach(uint bits in values){
            int small=(int)bits;
            long wide=small;
            ulong positive=bits;
            Note((float)wide); Note((float)positive);
            Note((double)small==(double)bits);
            Note((double)(uint)small==(double)bits);
        }
        Check(values[1]==42,"Promote"); End();

        foreach(uint bits in values){
            Note((int)bits<0);
            Note((int)bits>2);
            Note(bits>2);
            Note((int)bits>=-4);
            Note((uint)(int)bits==bits);
        }
        Check(values[2]==int.MaxValue,"Compare"); End();

        foreach(double v in new[]{-257.25,-3.0,-0.5,0.0,3.8,120.0,255.7,257.1,65536.0}){
            Note((int)v);Note((byte)v);Note((sbyte)v);
            Note((ushort)v);Note((short)v);Note((uint)v);
        }
        Check(values[3]>int.MaxValue,"Float"); End();

        foreach(uint bits in values){
            Note((byte)bits);Note((sbyte)bits);Note((short)bits);Note((ushort)bits);
        }
        Check(values[5]==uint.MaxValue,"Narrow"); End(); complete=true;
    }
}
