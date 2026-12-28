using System;
using System.Globalization;
using UnityEngine;

// Calls execute in both applications. Only the observer writes results.
// The observation itself is outside the exception capture around Execute.
public sealed partial class AlloyTrial : MonoBehaviour
{
    const Base64FormattingOptions Breaks = Base64FormattingOptions.InsertLineBreaks;
    static CultureInfo Inv => CultureInfo.InvariantCulture;
    static CultureInfo German => CultureInfo.GetCultureInfo("de-DE");
    static DateTime Stamp => new DateTime(2024,2,29,13,17,29,DateTimeKind.Utc);
    readonly byte[] payload = new byte[80];

    public const int Total=Count+422;
    public LinqTrial query;
    public NumericTrial numeric;
    public string[] results=new string[Total];
    public int count;
    public bool complete;
    CultureInfo previous;

    void Start()
    {
        previous=CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture=Inv;
        for(int i=0;i<payload.Length;i++)payload[i]=(byte)(i*13+97);
    }

    static string Bytes(byte[] bytes)
    {
        var chars=new char[bytes.Length];
        for(int i=0;i<bytes.Length;i++)chars[i]=(char)bytes[i];
        return new string(chars);
    }

    static string Describe(object value)
    {
        if(value==null)return "null";
        string name=value.GetType().Name+"=";
        if(value is byte[] bytes)return name+Bytes(bytes);
        if(value is char ch)return name+((int)ch).ToString(Inv);
        if(value is float single)return name+BitConverter.SingleToInt32Bits(single).ToString(Inv);
        if(value is double real)return name+BitConverter.DoubleToInt64Bits(real).ToString(Inv);
        if(value is DateTime date)return name+date.Ticks.ToString(Inv)+"/"+(int)date.Kind;
        if(value is decimal number){
            int[] bits=decimal.GetBits(number);
            return name+bits[0]+"/"+bits[1]+"/"+bits[2]+"/"+bits[3];
        }
        return name+value.ToString();
    }

    string WriteChars(bool wrap)
    {
        var chars=new char[128];
        chars[0]='[';chars[127]=']';
        int n=wrap?Convert.ToBase64CharArray(payload,2,73,chars,3,Breaks)
                  :Convert.ToBase64CharArray(payload,0,79,chars,1);
        return n.ToString(Inv)+"/"+new string(chars);
    }
    string TryString(int size)
    {
        var dst=new byte[36];
        dst[1]=1;dst[34]=99;
        bool ok=Convert.TryFromBase64String("YQABAg==",new Span<byte>(dst,2,size),out int written);
        return (ok?"+":"-")+written+"/"+Bytes(dst);
    }
    string TryChars(int size)
    {
        var dst=new byte[36];
        dst[1]=1;dst[34]=99;
        var src=new ReadOnlySpan<char>(".YQABAg==.".ToCharArray(),1,8);
        bool ok=Convert.TryFromBase64Chars(src,new Span<byte>(dst,2,size),out int written);
        return (ok?"+":"-")+written+"/"+Bytes(dst);
    }
    string TryEncode(int size)
    {
        var dst=new char[36];
        dst[1]='[';dst[34]=']';
        bool ok=Convert.TryToBase64Chars(new ReadOnlySpan<byte>(payload,3,9),
            new Span<char>(dst,2,size),out int written,Base64FormattingOptions.None);
        return (ok?"+":"-")+written+"/"+new string(dst);
    }
    // Explicit value-type methods must run against the same box on every call.
    struct Reading : IConvertible, IFormattable
    {
        int n;
        public Reading(int value) { n=value; }
        TypeCode IConvertible.GetTypeCode() => TypeCode.UInt16;
        int IConvertible.ToInt32(IFormatProvider p) => ++n+(p==null?0:100);
        string IConvertible.ToString(IFormatProvider p) => (p==null?"raw":"formatted")+"/"+n;
        string IFormattable.ToString(string format,IFormatProvider p) => "wrong overload";
        public override string ToString() => "reading";
        object IConvertible.ToType(Type t,IFormatProvider p)
        {
            if(t==typeof(Reading))return this;
            if(t==typeof(Version))return "version/"+n;
            throw new InvalidCastException();
        }
        bool IConvertible.ToBoolean(IFormatProvider p) => n!=0;
        char IConvertible.ToChar(IFormatProvider p) => (char)(n+65);
        sbyte IConvertible.ToSByte(IFormatProvider p) => (sbyte)(-n);
        byte IConvertible.ToByte(IFormatProvider p) => (byte)n;
        short IConvertible.ToInt16(IFormatProvider p) => (short)(n*2);
        ushort IConvertible.ToUInt16(IFormatProvider p) => (ushort)(n*3);
        uint IConvertible.ToUInt32(IFormatProvider p) => (uint)(n*4);
        long IConvertible.ToInt64(IFormatProvider p) => n*5;
        ulong IConvertible.ToUInt64(IFormatProvider p) => (ulong)(n*6);
        float IConvertible.ToSingle(IFormatProvider p) => n*.125f;
        double IConvertible.ToDouble(IFormatProvider p) => n*.25;
        decimal IConvertible.ToDecimal(IFormatProvider p) => n*.75m;
        DateTime IConvertible.ToDateTime(IFormatProvider p) => Stamp.AddDays(n);
    }
    sealed class Report : IFormattable
    {
        string IFormattable.ToString(string format,IFormatProvider p) =>
            (format??"none")+"/"+(p==null?"default":p.GetFormat(typeof(NumberFormatInfo))!=null?"number":"other");
        public override string ToString() => "report";
    }
    sealed class Caption
    {
        public override string ToString() => "caption";
    }
    [Flags] enum Bits : ulong { A=0x100000000UL, B=1UL<<63 }
    enum Signed : sbyte { Loss=-100, Gain=127 }
    static string Box()
    {
        object v=new Reading(10);
        int n=Convert.ToInt32(v);
        return n+"/"+Convert.ToInt32(v,Inv)+"/"+Convert.ToString(v);
    }
    static bool Same(object v,Type t) => ReferenceEquals(v,Convert.ChangeType(v,t,Inv));

    void Update()
    {
        if(complete)return;
        int end=Math.Min(Count,count+16);
        while(count<end){
            object value;
            try { value=Execute(count); }
            catch(Exception e) { results[count++]="!"+e.GetType().Name;continue; }
            results[count++]=Describe(value);
        }
        if(count==Count){
            CultureInfo.CurrentCulture=previous;
            if(!query.complete||query.checks!=46||!string.IsNullOrEmpty(query.failure)||
                query.count!=Total-Count||!numeric.complete||numeric.checks!=54||!string.IsNullOrEmpty(numeric.failure))
                throw new InvalidOperationException("Query or number checks: "+query.checks+" "+query.failure+" "+numeric.checks+" "+numeric.failure);
            for(int i=0;i<query.count;i++)
                results[count++]=Describe(query.samples[i]);
            complete=true;
        }
    }
}
