using System;
using System.Text;
using System.Runtime.InteropServices;
using UnityEngine;

public sealed class CharIOTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[8192];
    void Need(bool good,string why){if(!good)throw new Exception(why);checks++;}
    void Take(float v){samples[count++]=v;}
    void Bytes(byte[] values,int n){Take(n);for(int i=0;i<n;i++)Take(values[i]);}
    void Chars(char[] values,int n){Take(n);for(int i=0;i<n;i++)Take(values[i]);}

    unsafe void Test(Encoding encoding,string value){
        Take(encoding.CodePage);Take(encoding.WindowsCodePage);
        Take(encoding.IsSingleByte?1:0);Take(encoding.IsReadOnly?1:0);
        Take(encoding.IsBrowserDisplay?1:0);Take(encoding.IsBrowserSave?1:0);
        Take(encoding.IsMailNewsDisplay?1:0);Take(encoding.IsMailNewsSave?1:0);
        Take(encoding.IsAlwaysNormalized()?1:0);
        var header=encoding.GetPreamble();Bytes(header,header.Length);
        Need(encoding.Preamble.SequenceEqual(header),"header");
        foreach(int n in new []{0,1,2,7,32,65}){
            Take(encoding.GetMaxByteCount(n));
            Take(encoding.GetMaxCharCount(n));
        }
        var chars=value.ToCharArray();
        var bytes=encoding.GetBytes(value);
        Bytes(bytes,bytes.Length);
        Need(bytes.Length==encoding.GetByteCount(chars),"byte count");
        Need(value==encoding.GetString(bytes),"round trip");
        var alt=Encoding.GetEncoding(encoding.WebName);
        Need(alt.CodePage==encoding.CodePage,"name lookup");
        Need(Encoding.GetEncoding(encoding.CodePage).CodePage==encoding.CodePage,"code lookup");
        var copy=new byte[70];
        var letters=new char[64];
        var en=encoding.GetEncoder();
        int offset=0;
        for(int i=0;i<chars.Length;i++){
            int m=en.GetByteCount(chars,i,1,i==chars.Length-1);
            int k=en.GetBytes(chars,i,1,copy,offset,i==chars.Length-1);
            Take(k);Need(m==k,"byte delta");offset+=k;
        }
        Need(offset==bytes.Length&&bytes.AsSpan().SequenceEqual(copy.AsSpan(0,offset)),"encoder");
        var de=encoding.GetDecoder();
        offset=0;
        for(int i=0;i<bytes.Length;i++){
            bool flush=i+1==bytes.Length;
            int m=de.GetCharCount(bytes,i,1,flush);
            de.Convert(bytes,i,1,letters,offset,letters.Length-offset,flush,out int used,out int k,out bool done);
            Need(used==1&&m==k,"char delta");Take(k);Take(done?1:0);offset+=k;
        }
        Chars(letters,offset);
        Need(value==new string(letters,0,offset),"decoder");
        en.Reset();de.Reset();
        Array.Clear(copy,0,copy.Length);Array.Clear(letters,0,letters.Length);
        int w=encoding.GetBytes(value.AsSpan(),copy.AsSpan(2));
        int r=encoding.GetChars(copy.AsSpan(2,w),letters.AsSpan(1));
        Need(w==bytes.Length&&r==chars.Length&&value==new string(letters,1,r),"span conversion");
        Need(value==encoding.GetString(copy.AsSpan(2,w)),"span decode");
        fixed(char* p=chars)fixed(byte* b=copy)fixed(char* d=letters){
            int a=encoding.GetByteCount(p,chars.Length);
            Need(encoding.GetBytes(p,chars.Length,b,copy.Length)==a,"pointer encode");
            int c=encoding.GetCharCount(b,a);
            Need(encoding.GetChars(b,a,d,letters.Length)==c&&c==chars.Length,"pointer decode");
        }
        Need(value==new string(letters,0,chars.Length),"pointer output");
        var converted=Encoding.Convert(encoding,Encoding.UTF8,bytes);
        Need(Encoding.UTF8.GetString(converted)==value,"transcode");
        if(value.Length>4){
            var truncated=bytes.AsSpan(0,bytes.Length-1).ToArray();
            var replacement=encoding.GetChars(truncated);
            Chars(replacement,replacement.Length);
        }
    }
    void Extra(){
        var enc=new UTF8Encoding(false,true);
        int thrown=0;
        try{enc.GetString(new byte[]{237,160,130});}catch(DecoderFallbackException){thrown++;}
        try{enc.GetBytes(new[]{(char)0xdc20});}catch(EncoderFallbackException){thrown++;}
        Need(thrown==2,"exception fallbacks");
        var ascii=(Encoding)Encoding.ASCII.Clone();
        ascii.EncoderFallback=new EncoderReplacementFallback("!!");
        ascii.DecoderFallback=new DecoderReplacementFallback("#");
        Need(ascii.GetString(new byte[]{255,49})=="#1","replacement");
        var bytes=ascii.GetBytes("a水ßb");Bytes(bytes,bytes.Length);
        var de=Encoding.UTF8.GetDecoder();
        var letters=new char[6];
        Need(de.GetChars(new byte[]{0xf0,0x9f},0,2,letters,0)==0,"carry");
        de.Reset();
        Need(de.GetChars(new byte[]{65},0,1,letters,0,true)==1&&letters[0]=='A',"reset");
        byte[] odd={0xc0,0x80,0xe0,0x80,0x80,0xe2,65,0xed,0xa0,0x80,0xff,0xf0,0x80};
        var broken=Encoding.UTF8.GetChars(odd);Chars(broken,broken.Length);
        var signed=new long[]{long.MinValue+157,-9010345062453318036L,-911,0L,17L,long.MaxValue-91};
        var unsigned=new ulong[]{ulong.MaxValue,9223372036854775809UL,8197830637471122553UL,3270591091368690281UL};
        Bytes(MemoryMarshal.AsBytes(signed.AsSpan()).ToArray(),48);
        Bytes(MemoryMarshal.AsBytes(unsigned.AsSpan()).ToArray(),32);
        var words=new ushort[]{418,716,49778,64001};
        Need(Buffer.ByteLength(words)==8,"byte length");
        Buffer.BlockCopy(words,1,words,0,6);Buffer.SetByte(words,7,147);
        for(int i=0;i<8;i++)Take(Buffer.GetByte(words,i));
    }
    void Start(){
        try{
            foreach(var e in new Encoding[]{Encoding.UTF8,Encoding.Unicode,Encoding.BigEndianUnicode,Encoding.UTF32,
                new UTF32Encoding(true,true),new UnicodeEncoding(false,false)}){
                Test(e,"a\0β界🪐");
            }
            Test(Encoding.ASCII,"abc");
            Test(Encoding.GetEncoding(28591),"café");
            Extra();complete=true;
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
