using System;
using System.Runtime.InteropServices;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;

public sealed unsafe class RangeTrial : MonoBehaviour
{
    public bool complete;
    public int checks,count;
    public string failure;
    public float[] samples=new float[4096];
    [StructLayout(LayoutKind.Sequential)]
    public struct Point {public int tag;public float cost;}
    const string Library="ranges";
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]public delegate int Map(int item);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]public delegate int Lookup(IntPtr key,int item);

    [DllImport(Library)]static extern int regions([In,Out,MarshalAs(UnmanagedType.LPArray,SizeParamIndex=3)]int[] data,
        ref int middle,ref int tail,int n,int offset);
    [DllImport(Library,EntryPoint="regions")]static extern int Regions(int* data,int* middle,int* tail,int n,int offset);
    [DllImport(Library)]static extern int region_bytes(byte* data,byte* sub,int offset);
    [DllImport(Library)]static extern long sum_array(int* data,int length);
    [DllImport(Library)]static extern void patch(Point* data,int length,float weight);
    [DllImport(Library)]static extern ulong checksum(char* text,int length);
    [DllImport(Library)]static extern int cycle(int value,Map map);
    [DllImport(Library,EntryPoint="cycle")]static extern int CycleAgain(int value,Map map);
    [DllImport(Library)]static extern int context_sum(IntPtr context,int value,Lookup map);
    [DllImport(Library)]static extern void update_ptr(IntPtr target,IntPtr ptr);
    [DllImport(Library)]static extern int indirect(IntPtr address);
    [DllImport("xxhash")]static extern ulong XXH64(void* data,UIntPtr bytes,ulong seed);
    [DllImport("xxhash",EntryPoint="XXH64")]static extern ulong Hash(IntPtr data,UIntPtr bytes,ulong seed);

    void Require(bool ok,string name){if(!ok)throw new Exception(name);checks++;}
    void Number(float x){samples[count++]=x;}
    void Bits(ulong x){for(int i=0;i<4;i++){Number((ushort)x);x>>=16;}}
    static int Double(int n)=>n*2;
    static int More(int n)=>cycle(n+3,Double)-7;
    static int FromHandle(IntPtr key,int item)=>((int[])GCHandle.FromIntPtr(key).Target)[item];

    void Shared()
    {
        for(int n=5;n<34;n+=2){
            int i=n/2;
            var data=new int[n];
            for(int j=0;j<n;j++)data[j]=j*4-n;
            int value=regions(data,ref data[i],ref data[n-1],n,i);
            Require(value==data[i]+data[n-1]&&value>0,"interior reference");
            Number(value);Number(data[i]);Number(data[n-1]);
            fixed(int* first=data){
                var a=first+i;
                int v=Regions(first,a,first+n-1,n,i);
                Require(first+i==a&&a-first==i&&v==a[0]+first[n-1],"offset alias");
                Number(v);Number(*a);Number(first[n-1]);
                first[i]+=4;
                Require(data[i]==*a,"write through fixed");
                Number(sum_array(first,n));
                Bits(XXH64(first,(UIntPtr)(uint)(n*4),4));
            }
            var key=GCHandle.Alloc(data,GCHandleType.Pinned);
            try{
                Require(key.IsAllocated&&key.Target==data,"pin");
                IntPtr ptr=key.AddrOfPinnedObject();
                Bits(Hash(ptr,(UIntPtr)(uint)(n*4),4));
                Marshal.WriteInt32(ptr+4,53);
                Require(data[1]==53&&Marshal.ReadInt32(ptr,4)==53,"marshal pinned");
                int v=context_sum(GCHandle.ToIntPtr(key),i,FromHandle);
                Require(v==data[i]+data[i+1],"callback target");Number(v);
            }finally{key.Free();}
            Require(!key.IsAllocated,"unpin");
        }
        int counter=4;
        Map map=n=>counter+=n;
        Require(cycle(5,map)==10&&CycleAgain(3,map)==13&&cycle(7,More)==15,"nested callback");
        Number(counter);
        const string s="Glass \u03c0 \U0001f680";
        fixed(char* p=s){Bits(checksum(p,s.Length));Require(p[1]=='l',"UTF-16 pointer");}
    }

    void Native()
    {
        using(var points=new NativeArray<Point>(20,Allocator.Temp)){
            var first=(Point*)points.GetUnsafePtr();
            for(int i=0;i<points.Length;i++){
                first[i].tag=i*7;
                first[i].cost=-i*.125f;
            }
            var middle=new NativeSlice<Point>(points,3,14);
            var start=(Point*)middle.GetUnsafePtr();
            Require(start-first==3&&UnsafeUtility.SizeOf<Point>()==8&&UnsafeUtility.AlignOf<Point>()==4,"stride");
            patch(start,14,.25f);
            for(int i=0;i<20;i++){
                var q=UnsafeUtility.ReadArrayElement<Point>(first,i);
                Require(q.tag==points[i].tag&&q.cost==points[i].cost,"native alias");
                Number(q.tag);Number(q.cost);
            }
            var head=points[4];head.tag=123;
            UnsafeUtility.WriteArrayElement(first,9,head);
            Require(points[9].tag==123,"native write");
            UnsafeUtility.MemMove(first+3,first,8*10);
            Bits(XXH64(points.GetUnsafeReadOnlyPtr(),(UIntPtr)160,43));
        }
        var local=new Point{tag=13,cost=4.5f};
        patch(&local,1,.125f);
        Number(local.tag);Number(local.cost);
        Require(local.cost==6.125f,"local struct");
    }

    void Blocks()
    {
        const int length=96;
        byte* bytes=stackalloc byte[length];
        for(int i=0;i<length;i++)bytes[i]=(byte)(i+21);
        for(int i=1;i<80;i+=3){
            int x=region_bytes(bytes,bytes+i,i);
            Require(x==bytes[i]+bytes[i+1],"unaligned alias");
            Number(x);
        }
        var scratch=(byte*)UnsafeUtility.Malloc(length,16,Allocator.Temp);
        try{
            UnsafeUtility.MemCpy(scratch,bytes,length);
            Require(UnsafeUtility.MemCmp(bytes,scratch,length)==0,"memcpy");
            UnsafeUtility.MemSet(scratch,0x52,4);
            UnsafeUtility.MemClear(scratch+32,6);
            UnsafeUtility.MemCpyReplicate(scratch+8,scratch,4,6);
            UnsafeUtility.MemCpyStride(scratch+42,5,bytes,2,2,9);
            for(int i=0;i<length;i++)Number(scratch[i]);
            var word=new Point{tag=-49,cost=.625f};
            UnsafeUtility.CopyStructureToPtr(ref word,scratch);
            UnsafeUtility.CopyPtrToStructure(scratch,out Point read);
            Number(read.tag);Number(read.cost);
            Require(word.tag==read.tag&&read.cost==word.cost,"struct copy");
        }finally{UnsafeUtility.Free(scratch,Allocator.Temp);}
        var heap=Marshal.AllocHGlobal(40);
        try{
            Marshal.WriteInt32(heap,24,815);
            Marshal.WriteIntPtr(heap+8,heap+24);
            Require(indirect(heap+8)==815,"store pointer");
            update_ptr(heap+8,heap+20);
            Require(Marshal.ReadIntPtr(heap,8)==heap+20,"read pointer");
            int* p=(int*)heap;
            p[5]=207;
            Number(p[5]);Number(p[6]);
            Require(sum_array(p+5,2)==1022,"heap pointer");
        }finally{Marshal.FreeHGlobal(heap);}
        var big=(UIntPtr)0xfabccbaacede4180UL;
        Require(big==(UIntPtr)0xfabccbaacede4180UL&&big!=(UIntPtr)0xfabccbaacede4181UL,"pointer width");
        Bits(big.ToUInt64());
    }
    void Start(){
        try{Shared();Native();Blocks();complete=true;}
        catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
