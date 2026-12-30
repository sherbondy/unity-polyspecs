using System;
using UnityEngine;
using System.Collections.Generic;
using System.Runtime.Serialization;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RecoveryTrial : MonoBehaviour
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

    struct Counted : IEquatable<int>, IComparable<int>
    {
        public int visits, id;
        bool IEquatable<int>.Equals(int other) { ++visits;return id==other; }
        int IComparable<int>.CompareTo(int other) { ++visits;return id-other; }
    }
    class Tag : IComparable<string>, IEquatable<string>
    {
        public string id;
        public int calls;
        public bool Equals(string other) { ++calls; return id==other||other==null; }
        int IComparable<string>.CompareTo(string other) { ++calls; return other==null?-2:id.Length-other.Length; }
        public override string ToString() => '['+id+']';
    }
    sealed class Limit : ArgumentOutOfRangeException
    {
        public Limit(string key,object value) : base(key,value,"capacity") { }
        public Limit(SerializationInfo snapshot) : base(snapshot,default) { }
    }
    static bool Identity<T>(IEquatable<T> key,T value) => key.Equals(value);
    static int Order<T>(IComparable<T> key,T value) => key.CompareTo(value);
    static int Walk<T>(ref T key,int change) where T:struct,IEquatable<int>,IComparable<int>
    {
        if(key.Equals(change))return 0;
        return key.CompareTo(change);
    }
    void Fault(Exception e,int code,string message,Exception inner=null)
    {
        Note(e.HResult==code);Note(e.Message==message);Note(e.InnerException==inner);
        Check(e.HResult==code&&e.InnerException==inner,"error identity");
        Check(e.Message==message,"error detail "+e.Message);
    }
    void Start()
    {
        var cause=new InvalidOperationException("closed");
        var first=new ObjectDisposedException("cache");
        var empty=new ObjectDisposedException(null);
        var nested=new ObjectDisposedException("expired",cause);
        var label=new ObjectDisposedException("table","expired");
        Fault(first,-2146232798,"Cannot access a disposed object.\nObject name: 'cache'.");
        Fault(empty,-2146232798,"Cannot access a disposed object.");
        Fault(nested,-2146232798,"expired",cause);
        Fault(label,-2146232798,"expired\nObject name: 'table'.");
        Fault(new ObjectDisposedException("message",(Exception)null),-2146232798,"message");
        Note(first.ObjectName=="cache");Note(empty.ObjectName=="");Note(nested.ObjectName=="");Note(label.ObjectName=="table");
        End();
        var missing=new ArgumentNullException("queue");
        var invalid=new ArgumentException("bad","tick",cause);
        Fault(new ArgumentException(),-2147024809,"Value does not fall within the expected range.");
        Fault(new ArgumentException("bad","tick"),-2147024809,"bad\nParameter name: tick");
        Fault(invalid,-2147024809,"bad\nParameter name: tick",cause);
        Fault(missing,-2147467261,"Value cannot be null.\nParameter name: queue");
        Fault(new ArgumentNullException("a","required"),-2147467261,"required\nParameter name: a");
        Fault(new ArgumentNullException("b",cause),-2147467261,"b",cause);
        Note(invalid.ParamName=="tick");Note(missing.ParamName=="queue");End();
        var range=new ArgumentOutOfRangeException("cells",17,"capacity");
        Fault(new ArgumentOutOfRangeException(),-2146233086,"Specified argument was out of the range of valid values.");
        Fault(range,-2146233086,"capacity\nParameter name: cells\nActual value was 17.");
        Fault(new ArgumentOutOfRangeException("slot","gone"),-2146233086,"gone\nParameter name: slot");
        Fault(new ArgumentOutOfRangeException("gone",cause),-2146233086,"gone",cause);
        Note((int)range.ActualValue);Note(range.ParamName=="cells");
        var mark=new Tag{id="wind"};
        var live=new ArgumentOutOfRangeException("station",mark,"late");
        Note(live.ActualValue==mark);Note(live.Message.EndsWith("[wind]."));
        mark.id="tide";Note(live.Message.EndsWith("[tide]."));End();
        var info=new SerializationInfo(typeof(Limit),new FormatterConverter());
        var quota=new Limit("rooms",31);
        quota.GetObjectData(info,default);
        Note(info.GetString("Message")=="capacity");
        Note(info.GetString("ParamName")=="rooms");
        Note((int)info.GetValue("ActualValue",typeof(object)));
        var copy=new Limit(info);
        Note(copy.Message==quota.Message);Note(copy.ParamName=="rooms");Note((int)copy.ActualValue);
        Check(copy.Message=="capacity\nParameter name: rooms\nActual value was 31.","serialized details");
        End();
        Note(Identity(mark,null));Note(Identity(mark,"tide"));Note(Identity(mark,"rain"));
        Note(Order(mark,null)); Note(Order(mark,"a"));Note(mark.calls);
        bool failed=false;
        try{Identity<string>(null,"test");}catch(NullReferenceException){failed=true;}
        Check(failed&&mark.calls==5,"closed reference");Note(failed);End();
        var key=new Counted{id=9};
        IEquatable<int> boxed=key;
        Note(Identity(boxed,9));Note(Identity(boxed,10));
        Note(Order((IComparable<int>)boxed,2));Note(((Counted)boxed).visits);
        Note(key.visits); Check(((Counted)boxed).visits==3&&key.visits==0,"box retains mutations");End();
        Note(Walk(ref key,8));Note(Walk(ref key,9));Note(key.visits);
        Check(key.visits==3,"constrained writes");End();
        Note(Identity(float.NaN,float.NaN));Note(Order(double.NaN,3.0));
        Note(Identity(2.5m,2.50m));Note(Order(2.125m,3m));
        Note(Identity(9223372036854775807L,9223372036854775806L));
        Note(Order(9223372036854775807L,9223372036854775806L));
        Note(Order((byte)179,(byte)10));Note(Order((sbyte)-45,(sbyte)44));
        Note(Order((short)-12345,(short)12345));Note(Order((ushort)40000,(ushort)41));
        Note(Order('f','a'));Note(Order(109U,6U));Note(Order(-89,15));Note(Order(19f,11f));
        Note(Identity(true,true));Note(Identity(false,true));Note(Order(true,false));
        Note(Identity("wind","wind"));Note(Identity<string>("wind",null));Note(Order<string>("wind",null));
        End(); complete=true;
    }
}
