using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Linq;
using UnityEngine;
using Random=System.Random;

public sealed class FrameworkTrial : MonoBehaviour
{
    sealed class Alternating : Random
    {
        int index;
        public Alternating(int seed):base(seed){}
        protected override double Sample()=>++index%2==0?.875:.125;
    }
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[2048];

    void Check(bool ok,string reason){
        if(!ok)throw new Exception(reason);
        checks++;
    }
    // Store the two halves separately so every bit survives a float trace.
    void Word(int n){
        samples[count++]=(uint)n>>16;
        samples[count++]=n&65535;
    }
    void RandomValues(){
        foreach(int seed in new[]{0,1,-31,2147483647,int.MinValue}){
            var a=new Random(seed);
            var b=new Random(seed);
            for(int i=0;i<20;i++){
                int v=a.Next();
                Word(v);
                Check(v==b.Next()&&v>=0,"seed");
                Word(a.Next(int.MinValue,int.MaxValue));
                b.Next(int.MinValue,int.MaxValue);
                Word(a.Next(-1500000,1700000));
                b.Next(-1500000,1700000);
                Word(a.Next(0x410003));
                b.Next(0x410003);
                double x=a.NextDouble();
                Check(x==b.NextDouble()&&x>=0&&x<1,"sample");
                Word((int)(x*2147483647));
            }
            Check(a.Next(0)==0&&a.Next(-13,-13)==-13,"empty range");
            var bytes=new byte[29];
            a.NextBytes(bytes);
            foreach(byte item in bytes)samples[count++]=item;
            a.NextBytes(bytes.AsSpan(3,23));
            foreach(byte item in bytes)samples[count++]=item;
        }
        Random alternate=new Alternating(7);
        Check(alternate.Next(80)==10&&alternate.Next(-70,10)==0&&alternate.NextDouble()==.125,"virtual");
        try{alternate.Next(-1);Check(false,"negative");}catch(ArgumentOutOfRangeException){checks++;}
        try{alternate.Next(21,20);Check(false,"reversed");}catch(ArgumentOutOfRangeException){checks++;}
        try{alternate.NextBytes((byte[])null);Check(false,"null");}catch(ArgumentNullException){checks++;}
        var x1=new Random();
        var x2=new Random();
        Check(x1.Next()!=x2.Next()||x1.Next()!=x2.Next(),"seeded independently");
    }
    void Identifiers(){
        const string id="fe106789-bcde-48ab-9f21-123456789abc";
        var g=new Guid(id);
        var raw=g.ToByteArray();
        foreach(var item in raw)samples[count++]=item;
        Word(g.GetHashCode());
        Check(new Guid(raw)==g&&new Guid((ReadOnlySpan<byte>)raw)==g,"binary order");
        Check(new Guid(0xfe106789u,0xbcde,0x48ab,0x9f,0x21,0x12,0x34,0x56,0x78,0x9a,0xbc)==g,"unsigned");
        Check(new Guid(unchecked((int)0xfe106789),unchecked((short)0xbcde),0x48ab,0x9f,0x21,0x12,0x34,0x56,0x78,0x9a,0xbc)==g,"signed");
        Check(new Guid(unchecked((int)0xfe106789),unchecked((short)0xbcde),0x48ab,
            new byte[]{0x9f,0x21,0x12,0x34,0x56,0x78,0x9a,0xbc})==g,"tail");
        var output=new byte[18];
        Check(!g.TryWriteBytes(output.AsSpan(2,15))&&output[2]==0,"short bytes");
        Check(g.TryWriteBytes(output.AsSpan(2))&&new Guid(output.AsSpan(2))==g,"write bytes");
        Check(g.CompareTo(Guid.Empty)==1,"compare");
        Check(g.CompareTo((object)g)==0&&g.CompareTo((object)null)==1&&g.Equals((object)g)&&!g.Equals(id),"object");
        foreach(var f in new[]{"D","N","P","B","X"}){
            var text=g.ToString(f,null);
            samples[count++]=text.Length;
            foreach(char c in text)samples[count++]=c;
            Check(Guid.Parse(text)==g&&Guid.Parse(text.AsSpan())==g,"parse");
            Check(Guid.TryParse(text,out Guid a)&&a==g&&Guid.TryParse(text.AsSpan(),out a)&&a==g,"try parse");
            Check(Guid.ParseExact(text,f)==g&&Guid.ParseExact(text.AsSpan(),f.AsSpan())==g,"exact");
            Check(Guid.TryParseExact(text,f,out a)&&a==g&&Guid.TryParseExact(text.AsSpan(),f.AsSpan(),out a)&&a==g,"try exact");
            var chars=new char[76];
            Check(!g.TryFormat(chars.AsSpan(1,8),out int n,f)&&n==0&&chars[1]==0,"short chars");
            Check(g.TryFormat(chars.AsSpan(3),out n,f)&&n==text.Length&&new string(chars,3,n)==text,"format");
        }
        Check(!Guid.TryParseExact(id,"b",out var bad)&&bad==Guid.Empty,"wrong format");
        Check(!Guid.TryParse("not a guid",out bad)&&bad==Guid.Empty,"invalid");
        try{Guid.Parse("invalid");Check(false,"bad parse");}catch(FormatException){checks++;}
        try{new Guid(new byte[2]);Check(false,"bad binary");}catch(ArgumentException){checks++;}
        try{g.CompareTo((object)id);Check(false,"not a guid");}catch(ArgumentException){checks++;}
        var created=Guid.NewGuid();
        Check(created!=Guid.Empty&&created!=Guid.NewGuid()&&created.ToString()[14]=='4'&&(created.ToByteArray()[8]&192)==128,"uuid v4");
    }
    void Views(){
        var source=new List<int>{6,8};
        var exposed=source.AsReadOnly();
        IReadOnlyList<int> wrapper=new ReadOnlyCollection<int>(source);
        source.Insert(1,7);
        Check(exposed.Count==3&&exposed.IndexOf(7)==1&&exposed.Contains(8)&&wrapper[1]==7,"view");
        var e=exposed.GetEnumerator();
        Check(e.MoveNext()&&e.Current==6,"begin");
        source.Add(-42);
        try{e.MoveNext();Check(false,"version");}catch(InvalidOperationException){checks++;}
        Check(((IList)exposed).IsFixedSize&&((IList<int>)exposed).IsReadOnly,"read only");
        try{((IList<int>)exposed).Add(8);Check(false,"add");}catch(NotSupportedException){checks++;}
        try{((IList<int>)exposed)[0]=-30;Check(false,"write");}catch(NotSupportedException){checks++;}
        var into=new int[7];
        var other=Array.AsReadOnly(into);
        exposed.CopyTo(into,2);
        foreach(int n in other)Word(n);
        Check(other[2]==6&&other[5]==-42,"aliased array");
        Array grid=new int[,]{{4,5,6},{20,21,22}};
        IEnumerator cells=grid.GetEnumerator();
        try{var v=cells.Current;Check(false,"early");}catch(InvalidOperationException){checks++;}
        while(cells.MoveNext()){
            Check(cells.Current is int,"boxed");
            Word((int)cells.Current);
        }
        try{var v=cells.Current;Check(false,"late");}catch(InvalidOperationException){checks++;}
        cells.Reset();
        Check(cells.MoveNext()&&(int)cells.Current==4,"reset");
        var sequence=exposed.SelectMany((n,i)=>new[]{n,i},(n,m)=>n*10+m);
        source.Add(15);
        var result=sequence.ToArray();
        Check(result.Length==10&&result[9]==154,"flat map");
        foreach(var v in result)Word(v);
        var folded=source.SelectMany(n=>new[]{n,-n}).Sum();
        Check(folded==0,"flatten");
    }
    void Start(){
        try{
            RandomValues();
            Identifiers();
            Views();
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
