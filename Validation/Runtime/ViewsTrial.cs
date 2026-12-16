using System;
using System.Runtime.InteropServices;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;

public sealed unsafe class ViewsTrial : MonoBehaviour
{
    public bool complete;
    public int checks,count;
    public string failure;
    public float[] samples=new float[4096];
    [StructLayout(LayoutKind.Sequential)]public struct Entry {public int key;public float weight;}
    void Require(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Number(float v){samples[count++]=v;}
    void Binary(uint v){Number((ushort)v);Number((ushort)(v>>16));}
    static void Accumulate(Span<int> span){for(int i=0;i<span.Length;i++)span[i]+=i*3;}

    void Collections(){
        var original=new NativeArray<Entry>(20,Allocator.Temp);
        try{
            for(int i=0;i<20;i++)original[i]=new Entry{key=100+i,weight=-i*.5f};
            var raw=original.Reinterpret<byte>(8);
            var words=raw.Reinterpret<int>(1);
            Require(raw.Length==160&&words.Length==40,"reinterpret length");
            Require(raw.ReinterpretLoad<int>(8)==101,"load");
            raw.ReinterpretStore(8,203);
            Require(original[1].key==203,"store");
            var floats=words.Reinterpret<float>();
            floats[11]=-5.25f;
            Require(original[5].weight==-5.25f,"equal width");
            var ro=words.AsReadOnly().Reinterpret<uint>();
            Require(ro[2]==203&&ro.Length==40,"immutable reinterpret");
            var group=new NativeSlice<Entry>(original,2,14);
            var keys=group.SliceWithStride<int>();
            var weights=group.SliceWithStride<float>(4);
            Require(keys.Length==14&&weights.Stride==8&&weights[3]==-5.25f,"strided fields");
            var viaBytes=new NativeSlice<byte>(raw,16,14*8).SliceConvert<Entry>();
            for(int i=0;i<14;i++){
                keys[i]+=i*7;
                weights[i]-=2.5f;
                Require(viaBytes[i].key==keys[i]&&viaBytes[i].weight==weights[i],"shared stride");
                Number(original[2+i].key);Number(original[2+i].weight);
            }
            var block=words.GetSubArray(2,12);
            Span<int> window=block.AsSpan();
            ReadOnlySpan<int> read=words.AsReadOnly().AsReadOnlySpan();
            window[2]=117;
            Require(read[4]==117&&original[2].key==117,"native span");
            window.Slice(0,6).CopyTo(window.Slice(2));
            for(int i=0;i<40;i++)Binary(ro[i]);
            Number(words.AsReadOnly().UnsafeElementAt(2));
            var first=words.GetSubArray(2,6);
            Accumulate(first);
            Require(first[3]==window[3],"implicit");
            ReadOnlySpan<int> converted=first;
            for(int i=0;i<6;i++)Binary((uint)converted[i]);
            var p=(int*)first.GetUnsafePtr();
            for(int i=0;i<6;i++)Require(p[i]==converted[i],"converted");
        }finally{original.Dispose();}
    }

    void Managed(){
        var v=new Entry[17];
        for(int i=0;i<v.Length;i++)v[i]=new Entry{key=42+i,weight=-i*1.25f};
        var s=v.AsSpan().Slice(1,15);
        var data=MemoryMarshal.AsBytes(s);
        var f=MemoryMarshal.Cast<byte,float>(data);
        var u=MemoryMarshal.Cast<float,int>(f);
        Require(data.Length==120&&f.Length==30,"cast length");
        u[2]+=3;f[3]-=.25f;
        Require(v[2].key==47&&v[2].weight==-2.75f,"cast alias");
        var rec=new Entry{key=1234,weight=81.125f};
        MemoryMarshal.Write(data.Slice(8),ref rec);
        Require(MemoryMarshal.TryRead(data.Slice(8),out Entry other),"read");
        Require(v[2].weight==other.weight&&other.key==1234,"write");
        Require(!MemoryMarshal.TryRead(data.Slice(115),out Entry _),"short read");
        Require(!MemoryMarshal.TryWrite(data.Slice(115),ref rec),"short write");
        var sub=MemoryMarshal.CreateSpan(ref v[3],7);
        var ro=MemoryMarshal.CreateReadOnlySpan(ref v[4],6);
        sub[1]=rec;
        Require(ro[0].key==1234&&ro[0].weight==v[4].weight,"byref view");
        MemoryMarshal.GetReference(sub).weight=-1.5f;
        var item=MemoryMarshal.Read<Entry>(data.Slice(16));
        Require(item.weight==v[3].weight&&item.weight==-1.5f,"ref write");
        foreach(byte b in data)Number(b);
        ReadOnlySpan<Entry> all=v;
        ReadOnlySpan<byte> bytes=MemoryMarshal.AsBytes(all);
        Require(bytes[8]==43&&bytes.Length==136,"read-only length");
        Span<byte> a=stackalloc byte[36];
        a.Fill(3);
        var pairs=MemoryMarshal.Cast<byte,short>(a);
        for(int i=0;i<pairs.Length;i++){pairs[i]+=(short)i;Number(pairs[i]);}
        a.Slice(0,34).CopyTo(a.Slice(2));
        pairs.Slice(7,3).Clear();
        foreach(byte b in a)Number(b);
        fixed(byte* ptr=a){
            ptr[10]=75;Require(a[10]==75,"fixed span");
            var view=new ReadOnlySpan<byte>(ptr+9,7);
            Require(view[1]==75&&view.Length==7,"read-only pointer span");
        }
        Span<char> letters=stackalloc char[4];
        letters[0]='w';letters[1]='a';letters[2]='v';letters[3]='e';
        Require(letters.ToString()=="wave","stack char storage");
    }

    void Pixels(){
        var tex=new Texture2D(4,4,TextureFormat.RGBA32,false);
        try{
            const int n=64;
            byte* value=stackalloc byte[n];
            for(int i=0;i<n;i++)value[i]=(byte)(i*7+31);
            tex.LoadRawTextureData((IntPtr)value,n);
            var colors=tex.GetRawTextureData<Color32>();
            var bytes=colors.Reinterpret<byte>(4);
            for(int i=0;i<n;i++){
                Require(bytes[i]==value[i],"texture pointer");
                Number(bytes[i]);
            }
            var target=bytes.AsSpan();
            target.Slice(4,12).Fill(49);
            Require(colors[2].g==49,"pixel write");
            var p=Marshal.AllocHGlobal(n);
            try{
                Marshal.Copy(bytes.ToArray(),0,p,n);
                Marshal.WriteInt32(p,8,0x64636261);
                tex.LoadRawTextureData(p,n);
                var back=tex.GetRawTextureData();
                foreach(var b in back)Number(b);
                Require(back[8]==97&&back[11]==100,"native texture transfer");
            }finally{Marshal.FreeHGlobal(p);}
        }finally{Destroy(tex);}
    }
    void Start(){
        try{Collections();Managed();Pixels();complete=true;}
        catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
