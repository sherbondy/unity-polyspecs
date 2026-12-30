using System;
using UnityEngine;
using Unity.Properties;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ShorthandTrial : MonoBehaviour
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

    enum Rank : short { Basic=-1, Bronze=1, Silver=2, Gold=3 }
    struct Cost { public int value; }
    void Start()
    {
        int initial=243;
        Note(TypeConversion.Convert<int,byte>(ref initial));
        initial=387;
        Note(TypeConversion.TryConvert(ref initial,out byte wrapped)); Note(wrapped);
        Note(TypeConversion.TryConvert(ref initial,out sbyte signed)); Note(signed);
        initial=-7;
        Note(TypeConversion.TryConvert(ref initial,out ushort unsigned)); Note(unsigned);
        Note(TypeConversion.TryConvert(ref initial,out uint big));
        Note((int)big);
        Check(initial==-7,"Integer source");
        End();

        foreach(string value in new[]{"47","0x20","+8","2.5"," 14 ","","bad","-3","32769"}){
            string v=value;
            Note(TypeConversion.TryConvert(ref v,out short number)); Note(number);
            Note(TypeConversion.TryConvert(ref v,out float real)); Note(real);
            Note(TypeConversion.TryConvert(ref v,out bool flag)); Note(flag);
        }
        Check(initial==-7,"Text");
        End();

        foreach(string value in new[]{"true"," True ","false","FALSE","1","0","yes","no",null}){
            string v=value;
            Note(TypeConversion.TryConvert(ref v,out bool flag)); Note(flag);
        }
        bool toggle=true;
        Note(TypeConversion.Convert<bool,string>(ref toggle)=="True");
        Note(TypeConversion.TryConvert(ref toggle,out int one)); Note(one);
        Check(toggle,"Flags");
        End();

        foreach(float value in new[]{.25f,1.5f,-3.9f,-.5f,0f,9f,257f}){
            float v=value;
            Note(TypeConversion.TryConvert(ref v,out short number)); Note(number);
            Note(TypeConversion.TryConvert(ref v,out bool flag)); Note(flag);
        }
        char input='A';
        Note(TypeConversion.TryConvert(ref input,out int code)); Note(code);
        Note(TypeConversion.TryConvert(ref input,out string letter)); Note(letter=="A");
        Check(input=='A',"Numbers");
        End();

        foreach(string value in new[]{"Basic","silver","Silver"," Gold ","-1","12","none",""}){
            string v=value;
            Note(TypeConversion.TryConvert(ref v,out Rank rank)); Note((int)rank);
        }
        Rank item=Rank.Gold;
        Note(TypeConversion.TryConvert(ref item,out string named)); Note(named=="Gold");
        Note(TypeConversion.TryConvert(ref item,out int exported)); Note(exported);
        int unusual=12;
        Note(TypeConversion.TryConvert(ref unusual,out Rank raw)); Note((int)raw);
        Check(item==Rank.Gold,"Enums");
        End();

        int? maybe=18;
        Note(TypeConversion.TryConvert(ref maybe,out int actual)); Note(actual);
        Note(TypeConversion.TryConvert(ref maybe,out float f)); Note(f);
        maybe=null;
        Note(TypeConversion.TryConvert(ref maybe,out actual)); Note(actual);
        Note(TypeConversion.TryConvert(ref maybe,out f)); Note(f);
        int x=4;
        Note(TypeConversion.TryConvert(ref x,out int? optional)); Note(optional??-1);
        Check(x==4,"Optional");
        End();

        object box=42;
        Note(TypeConversion.TryConvert(ref box,out int read)); Note(read);
        Note(TypeConversion.TryConvert(ref box,out float single)); Note(single);
        Note(TypeConversion.TryConvert(ref box,out string text)); Note(text=="42");
        box="17";
        Note(TypeConversion.TryConvert(ref box,out read)); Note(read);
        box=null;
        Note(TypeConversion.TryConvert(ref box,out read)); Note(read);
        Note(TypeConversion.TryConvert(ref x,out object result)); Note(result is int);
        if(result is int n)Note(n);
        Check(box==null,"Boxes");
        End();

        int count=0;
        var cost=new Cost{value=9};
        try { TypeConversion.Convert<Cost,int>(ref cost); }
        catch(InvalidOperationException) { count++; }
        Note(count);
        TypeConversion.Register<Cost,int>(Discount);
        Note(TypeConversion.Convert<Cost,int>(ref cost)); Note(cost.value);
        Note(TypeConversion.TryConvert(ref cost,out int price)); Note(price); Note(cost.value);
        Check(cost.value==11,"Reference converter");
        End(); complete=true;
    }
    static int Discount(ref Cost cost) => ++cost.value*3;
}
