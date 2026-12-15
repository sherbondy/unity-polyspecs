using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;
using System.Threading;

public sealed class NumericTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool complete;
    void Check(bool valid,string message)
    {
        ++checks;
        if(!valid&&string.IsNullOrEmpty(failure))failure=checks+" "+message;
    }
    void Start()
    {
        var inv=CultureInfo.InvariantCulture;
        Check(NumberFormatInfo.GetInstance(inv).NumberDecimalSeparator==".","invariant");
        var french=CultureInfo.GetCultureInfo("fr-FR");
        var german=new CultureInfo("de-DE");
        var original=Thread.CurrentThread.CurrentCulture;
        Check(german.NumberFormat.NumberDecimalSeparator==",","German decimal");
        Check(french.NumberFormat.NumberDecimalSeparator==",","French decimal");
        Check(NumberFormatInfo.InvariantInfo.IsReadOnly,"read only");
        var nf=(NumberFormatInfo)inv.NumberFormat.Clone();
        nf.NumberDecimalSeparator=":";
        nf.NumberGroupSizes=new[]{3,2};
        nf.NumberGroupSeparator="_";
        nf.NegativeSign="~";
        Check(12345678.5.ToString("N3",nf)=="1_23_45_678:500","variable group size");
        Check(int.Parse("~4_00",NumberStyles.Number,nf)==-400,"negative sign");
        Check(float.Parse("1.234,75",german)==1234.75f,"localized parse");
        Check(decimal.Parse("123.456,789",german)==123456.789m,"localized decimal");
        Check(float.TryParse("7:5E+2",NumberStyles.Float,nf,out float v)&&v==750,"numeric style");
        Check(!byte.TryParse("256",out byte tiny)&&tiny==0,"overflow clears output");
        Check(int.Parse("ffffffff",NumberStyles.HexNumber,inv)==-1,"signed hex");
        Check(long.Parse("-9223372036854775808",inv)==long.MinValue,"minimum signed");
        Check(ulong.Parse("18446744073709551615",inv)==ulong.MaxValue,"maximum unsigned");
        Check(!ulong.TryParse("18446744073709551616",out var large)&&large==0,"64 bit overflow");
        Check((-2L).ToString("X",inv)=="FFFFFFFFFFFFFFFE","long bits");
        Check(long.MinValue.ToString(inv)=="-9223372036854775808","long min string");
        Check(1.25f.ToString("E2",inv)=="1.25E+000","scientific");
        Check(0.005f.ToString("P2",inv)=="0.50 %","percent");
        Check(1234.5m.ToString("C",inv)=="¤1,234.50","currency");
        Check((-8.75m).ToString("00.0;[00.0];'empty'",inv)=="[08.8]","sections");
        Check(0.ToString("00.0;[00.0];'empty'",inv)=="empty","zero section");
        Check(2500000.ToString("0.##,,",inv)==2500000.ToString("0.##",inv),"decimal comma");
        Check(2500000.ToString("0,,.##",inv)=="2.5","comma scaling");
        Check(string.Format(german,"{0:N1}|{1:00}",1234.5,3)=="1.234,5|03","composite");
        Check(Convert.ToChar("7")=='7'&&Convert.ToChar(67)=='C',"character");
        Check(Convert.ToByte("ff",16)==255,"base16 byte");
        Check(Convert.ToInt32("0xFFFFffff",16)==-1,"base16 signed");
        Check(Convert.ToInt64("8000000000000000",16)==long.MinValue,"base16 long");
        Check(Convert.ToUInt64("1777777777777777777777",8)==ulong.MaxValue,"octal");
        Check(Convert.ToString(-1,2)==new string('1',32),"binary");
        Check(Convert.ToString(-3L,16)=="fffffffffffffffd","signed hex bridge");
        Check(Convert.ToInt32(2.5)==2&&Convert.ToInt32(3.5)==4,"ties to even");
        Check(Convert.ToInt16(-2.5m)==-2&&Convert.ToInt16(-3.5m)==-4,"decimal midpoint");
        Check(Convert.ToDecimal("1,25",german)==1.25m,"decimal conversion");
        Check(Convert.ToDouble("4,5",french)==4.5,"French conversion");
        Check(Convert.ToBoolean(" True ")&&!Convert.ToBoolean(0L),"convert boolean");
        Check(Convert.ToString(false)=="False"&&Convert.ToString('猫')=="猫","primitive labels");
        Check((int)Convert.ChangeType("32",typeof(int),inv)==32,"ChangeType Type");
        Check((float)Convert.ChangeType("7,5",TypeCode.Single,german)==7.5f,"ChangeType code");
        Check(Convert.GetTypeCode(4UL)==TypeCode.UInt64&&Convert.GetTypeCode(null)==TypeCode.Empty,"boxing");
        Check(Convert.ToDateTime("2025-04-03",inv).Month==4,"date conversion");
        float nan=float.NaN;
        Check(nan.Equals(float.NaN)&&!nan.Equals((object)double.NaN),"typed equality");
        Check(nan.CompareTo(0f)<0&&nan.CompareTo(float.NaN)==0,"NaN ordering");
        Check(0.0f.Equals(-0.0f)&&1.5f.Equals((object)1.5f),"boxed equality");
        Check(((short)-2).GetHashCode()==-65538&&nan.GetHashCode()==2139095040,"hash");
        var data=new char[15];
        Check(42.TryFormat(data.AsSpan(),out int size,"D4".AsSpan(),inv)&&size==4&&new string(data,0,4)=="0042","span format");
        Check(int.Parse(data.AsSpan(0,4),NumberStyles.Integer,inv)==42,"span parse");
        bool refused=false;
        try{Convert.ToChar(-1);}catch(OverflowException){refused=true;}
        Check(refused,"char overflow");
        refused=false;
        try{Convert.ToByte((ushort)256);}catch(OverflowException){refused=true;}
        Check(refused,"byte overflow");
        refused=false;
        try{Convert.ToChar("ab");}catch(FormatException){refused=true;}
        Check(refused,"char length");
        refused=false;
        try{int.Parse("1",NumberStyles.HexNumber|NumberStyles.AllowDecimalPoint,inv);}
        catch(ArgumentException){refused=true;}
        Check(refused,"styles");
        Check(Thread.CurrentThread.CurrentCulture.Name==original.Name,"thread");
        try{
            Thread.CurrentThread.CurrentCulture=german;
            Check(1234.5.ToString("N1")=="1.234,5","ambient culture");
            Check(Convert.ToDouble("7,25")==7.25,"ambient parse");
        }finally{Thread.CurrentThread.CurrentCulture=original;}
        complete=true;
    }
}
