using System;
using System.Collections;
using System.IO.Hashing;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using UnityEngine;

public sealed class DigestTrial : MonoBehaviour
{
    public bool complete;
    public int checks,count;
    public string failure;
    public float[] samples=new float[4096];
    void Require(bool ok,string name){if(!ok)throw new Exception(name);checks++;}
    void Number(float n){samples[count++]=n;}
    void Bytes(ReadOnlySpan<byte> data){
        for(int i=0;i<data.Length;i+=2)Number(data[i]+256*data[i+1]);
    }
    static byte[] Hash(int k,byte[] data){
        switch(k){
            case 0:return Crc32.Hash(data);
            case 1:return Crc64.Hash(data);
            case 2:return XxHash32.Hash(data,-31);
            case 3:return XxHash64.Hash(data,-911);
            case 4:return XxHash3.Hash(data,723);
            default:return XxHash128.Hash(data,819);
        }
    }
    static bool Try(int k,ReadOnlySpan<byte> data,Span<byte> dest,out int count){
        switch(k){
            case 0:return Crc32.TryHash(data,dest,out count);
            case 1:return Crc64.TryHash(data,dest,out count);
            case 2:return XxHash32.TryHash(data,dest,out count,-31);
            case 3:return XxHash64.TryHash(data,dest,out count,-911);
            case 4:return XxHash3.TryHash(data,dest,out count,723);
            default:return XxHash128.TryHash(data,dest,out count,819);
        }
    }
    static NonCryptographicHashAlgorithm New(int k){
        switch(k){
            case 0:return new Crc32();
            case 1:return new Crc64();
            case 2:return new XxHash32(-31);
            case 3:return new XxHash64(-911);
            case 4:return new XxHash3(723);
            default:return new XxHash128(819);
        }
    }
    void Check(int k,int n){
        var data=new byte[n];
        for(int i=0;i<data.Length;i++)data[i]=(byte)(5+7*i*i+i/3);
        byte[] expected=Hash(k,data);
        Bytes(expected);
        Span<byte> output=stackalloc byte[16];
        Require(!Try(k,data,output.Slice(0,3),out int count)&&count==0,"short output");
        Require(Try(k,data,output,out count)&&count==expected.Length,"hash size");
        Require(output.Slice(0,count).SequenceEqual(expected),"one shot");
        var h=New(k);
        Require(h.HashLengthInBytes==count,"instance size");
        int head=n*2/3;
        h.Append(data.AsSpan(0,head));
        Bytes(h.GetCurrentHash());
        h.Append(data.AsSpan(head));
        Require(h.TryGetCurrentHash(output,out count)&&output.Slice(0,count).SequenceEqual(expected),"update");
        Require(h.GetHashAndReset().AsSpan().SequenceEqual(expected),"get and reset");
        h.Append(data);
        Require(h.TryGetHashAndReset(output,out count)&&count==expected.Length&&output.Slice(0,count).SequenceEqual(expected),"append bytes");
        Bytes(output.Slice(0,count));
    }

    unsafe void References(){
        var data=new int[12];
        for(int i=0;i<data.Length;i++)data[i]=i*3+1;
        ref int head=ref data[0];
        Require(Unsafe.SizeOf<int>()==4&&Unsafe.IsNullRef(ref Unsafe.NullRef<int>()),"null reference");
        for(int i=1;i<data.Length;i++){
            ref int value=ref Unsafe.Add(ref head,i);
            Require(Unsafe.AreSame(ref value,ref data[i]),"same location");
            Require(Unsafe.IsAddressGreaterThan(ref value,ref head)&&Unsafe.IsAddressLessThan(ref head,ref value),"ordering");
            Require(Unsafe.Subtract(ref value,i)==head,"subtract");
            IntPtr n=Unsafe.ByteOffset(ref head,ref value);
            Number((int)n);
            Require(Unsafe.AddByteOffset(ref head,n)==value&&Unsafe.SubtractByteOffset(ref value,n)==head,"bytes");
            Unsafe.As<int,uint>(ref value)+=773;
            Number(data[i]);
        }
        object box=17;
        Unsafe.Unbox<int>(box)=53;
        Require((int)box==53,"unbox");
        byte* bytes=stackalloc byte[64];
        Unsafe.InitBlock(bytes,13,64);
        Unsafe.WriteUnaligned(bytes+3,0x76543210);
        Require(Unsafe.ReadUnaligned<int>(bytes+3)==0x76543210,"unaligned");
        Unsafe.CopyBlock(bytes+9,bytes,8);
        Require(Unsafe.ReadUnaligned<int>(bytes+12)==0x76543210,"block");
        Unsafe.AsRef<int>(bytes+20)=-303;
        Require(Unsafe.Read<int>(bytes+20)==-303,"as ref");
        for(int i=0;i<32;i++)Number(bytes[i]);
    }
    unsafe struct InlineBytes {
        public int label;
        public fixed ushort words[37];
        public byte marker;
    }
    unsafe void Extra(){
        InlineBytes x=default;
        x.label=-37;
        x.marker=221;
        for(int i=0;i<37;i++)x.words[i]=(ushort)(i*569+71);
        var y=x;
        for(int i=0;i<37;i++){
            x.words[i]^=(ushort)(i+1);
            Number(x.words[i]);
            Number(y.words[i]);
            Require(y.words[i]==i*569+71&&x.words[i]!=y.words[i],"inline storage copied by value");
        }
        Require(y.marker==221&&y.label==-37,"adjacent fields");
        var z=MemoryMarshal.AsBytes(MemoryMarshal.CreateSpan(ref y,1));
        z[6]=254;
        Require(y.words[1]==766,"inline view");
        Number(y.words[1]);

        const string key="PolySpecs.Test.Switch";
        Require(!AppContext.TryGetSwitch(key,out bool missing)&&!missing,"unknown switch");
        AppContext.SetSwitch(key,true);
        Require(AppContext.TryGetSwitch(key,out bool yes)&&yes,"set switch");
        AppContext.SetSwitch(key,false);
        Require(AppContext.TryGetSwitch(key,out bool no)&&!no,"clear switch");
        bool caught=false;
        try { Crc32.Hash(ReadOnlySpan<byte>.Empty,new byte[2]); }
        catch(ArgumentException e) {
            caught=true;
            // Compare the embedded message independently of the CLR's localized parameter suffix.
            int n=e.Message.IndexOf('.');
            Require(n>0,"resource text");
            for(int i=0;i<=n;i++)Number(e.Message[i]);
        }
        Require(caught,"undersized destination throws");
    }

    IEnumerator Start(){
        try{References();Extra();}catch(Exception e){failure=e.Message;yield break;}
        foreach(var n in new[]{0,1,2,3,4,7,8,9,15,16,17,31,32,33,63,64,65,127,128,129,239,240,241,255,256,257,1024,1031}){
            for(int k=0;k<6;k++){
                try{Check(k,n);}catch(Exception e){failure=k+"/"+n+" "+e.GetType().Name+" "+e.Message;yield break;}
                yield return null;
            }
        }
        complete=true;
    }
}
