#if UNITY_6000_7_OR_NEWER
using System;
using System.Runtime.InteropServices;
using UnityEngine;
using Unity.IntegerTime;
using Rate=Unity.IntegerTime.RationalTime.TicksPerSecond;

// Use the same script in the compiled player and the signed Lens. Split
// every 64-bit counter into exact 16-bit samples for the shared recorder.
public sealed class FrameTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    int phase;
    [StructLayout(LayoutKind.Explicit)]
    struct Alias
    {
        [FieldOffset(0)] public long bits;
        [FieldOffset(0)] public double value;
        [FieldOffset(4)] public int high;
    }

    [Serializable]
    public sealed class Details
    {
        public string text;
        public int[] counters;
    }
    public Details info=new Details();
    public string[] labels={null,"Game"};
    public System.Collections.Generic.List<string> list=new System.Collections.Generic.List<string>{null};
    public System.Collections.Generic.List<int> unused;
    [SerializeReference] public Details absent;
    public Transform missing;
    [NonSerialized] public string local;
    void Fields()
    {
        Check(failure==string.Empty&&local==null);
        Check(info.text==string.Empty&&info.counters!=null&&info.counters.Length==0);
        Check(labels.Length==2&&labels[0]==string.Empty&&labels[1]=="Game");
        Check(list.Count==1&&list[0]==string.Empty);
        Check(unused!=null&&unused.Count==0);
        Check(absent==null&&missing==null);
    }

    void Check(bool ok)
    {
        if(!ok)throw new Exception("failed clock check "+checks);
        ++checks;
    }

    void Record(long x)
    {
        for(int i=0;i<4;i++){samples[count++]=x&65535L;x>>=16;}
    }
    void Record(RationalTime x)
    {
        Record(x.Count);Record(x.Ticks.Numerator);Record(x.Ticks.Denominator);
    }
    void Rates()
    {
        var first=new Alias{value=-.5};
        var copy=first;copy.high=0;
        Check(first.value==-.5&&copy.bits==0);
        var box=new Alias[]{first,copy};
        ref var field=ref box[1].high;
        field=1072693248;
        Check(box[1].value==1&&box[0].value==-.5&&copy.value==0);
        var zero=default(RationalTime);
        Check(!zero.IsValid()&&!zero.Ticks.Valid);
        bool threw=false;
        try{zero.ToDouble();}catch(ArgumentException){threw=true;}
        Check(threw);
        var rate=new Rate(60000,2002);
        Check(rate.Valid&&rate.Numerator==30000&&rate.Denominator==1001);
        var baseRate=new Rate(10,1);
        foreach(var n in new[]{1L,-1,3,-3,5,6,15,-19,(1L<<32)+1,(1L<<49)+7,long.MaxValue,long.MinValue}){
            var t=new RationalTime(n,baseRate);
            var z=new RationalTime(3,baseRate);
            Record(t);Record(t.Convert(rate));Record(t.Convert(new Rate(4,1)));
            Record(t.Convert(Rate.DefaultTicksPerSecond));
            Record(t.Add(z));Record(t.Subtract(z));Record(t.Multiply(z));Record(t.Divide(z));
            Check(t.IsValid()&&t.Count==n);
        }
        threw=false;
        try{new RationalTime(5,baseRate).Subtract(new RationalTime(1,rate));}
        catch(ArgumentException){threw=true;}
        Check(threw);
        foreach(var seconds in new[]{-1.26,-.001,.02f,1d/30,.3,1.9999999999999998,7d/3,10000000d}){
            var t=RationalTime.FromDouble(seconds,rate);
            Record(t);
            Record(RationalTime.FromDouble(seconds,Rate.DefaultTicksPerSecond));
            Record(((DiscreteTime)t).Value);
            var d=(DiscreteTime)seconds;
            Record(d.Value);Record((d*.625d).Value);Record((d/3L).Value);
            Record((d+d).Value);Record((d-DiscreteTime.FromTicks(42)).Value);
            Record(d.Abs().Value);Record(d.Floor().Value);
            Check(Math.Abs(t.ToDouble()-seconds)<=.034);
            Check(d.Clamp(d,d).CompareTo(d)==0&&d.Equals(d));
        }
        foreach(var hz in new[]{30,60,27,1001,0}){
            Time.captureFramerate=hz;
            Record(Time.captureDeltaTimeRational);Record(Time.captureFramerate);
            Check(Time.captureFramerate==hz);
        }
        foreach(var step in new[]{.02f,.001f,1f/30f,1f/60f,1f/1001f}){
            Time.fixedDeltaTime=step;
            Time.captureDeltaTime=step;
            Record(Time.captureDeltaTimeRational);
            Record(BitConverter.SingleToInt32Bits(Time.fixedDeltaTime));
            Check(Time.captureDeltaTime==Time.fixedDeltaTime);
        }
        Time.fixedDeltaTime=.02f;
        Time.captureDeltaTimeRational=new RationalTime(1,rate);
        Time.timeScale=1;
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            if(phase++==0){Fields();Rates();return;}
            var clock=Time.timeAsRational;
            Record(clock);Record(Time.captureDeltaTimeRational);
            Record(BitConverter.SingleToInt32Bits(Time.deltaTime));
            Record(BitConverter.SingleToInt32Bits(Time.fixedTime));
            Check(Math.Abs(clock.ToDouble()-Time.timeAsDouble)<1e-7);
            switch(phase){
                case 2:Time.timeScale=.25f;break;
                case 3:Time.timeScale=.5f;break;
                case 4:Time.timeScale=.75f;break;
                case 5:Time.timeScale=1.2f;break;
                case 6:Time.timeScale=1.5f;break;
                case 7:Time.timeScale=2.5f;break;
                case 8:Time.timeScale=0;break;
                case 9:Time.timeScale=2;break;
                case 10:Time.timeScale=1;break;
                case 11:Time.captureDeltaTimeRational=new RationalTime(2,new Rate(24,1));break;
                case 12:Time.captureDeltaTimeRational=new RationalTime(1,new Rate(30000,1001));break;
                case 13:Time.captureFramerate=30;break;
                case 14:Time.captureFramerate=0;complete=true;break;
            }
        }catch(Exception e){failure=e.Message;}
    }
}
#endif
