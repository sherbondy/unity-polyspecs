using System;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class SpindleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[320];
    public string failure;
    public bool complete;
    void Note(int[] lanes)
    {
        if (lanes == null || lanes.Length == 0) { failure = "Missing output"; return; }
        ++checks;
        foreach (var bits in lanes)
        {
            samples[count++] = bits & 65535;
            samples[count++] = (uint)bits >> 16;
        }
    }
    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0: Note(SpindleOperations.Blocks()); break;
            case 1: Note(SpindleOperations.Buffers()); break;
            case 2: Note(SpindleOperations.Pages()); break;
            case 3: Note(SpindleOperations.Packet()); break;
            case 4: Note(SpindleOperations.Grow()); break;
            case 5: Note(SpindleOperations.Ranges()); break;
            case 6: Note(SpindleOperations.Handles()); break;
            case 7: Note(SpindleOperations.Containers()); break;
            case 8: Note(SpindleOperations.Lifetime()); break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class SpindleOperations
{
    static int Flag(bool x) => x ? 1 : 0;

    public static int[] Blocks()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(1024);
        var handle = memory.Handle;
        int n0 = memory.BlocksAllocated;
        var a = memory.AllocateNativeArray<int>(32768);
        var b = memory.AllocateNativeArray<int>(1000);
        a[259] = 117;
        b[19] = a[259] + 4;
        int n1 = memory.BlocksAllocated, sum = b[19];
        memory.Rewind();
        int n2 = memory.BlocksAllocated;
        var c = memory.AllocateNativeList<int>(11);
        c.AddNoResize(37);
        c.Add(12);
        var alias = c.AsArray();
        alias[1] += 3;
        sum += c[1] + c[0] + c.Capacity;
        memory.Rewind();
        int n3 = memory.BlocksAllocated;
        int flags = Flag(handle.IsCustomAllocator) + 2 * Flag(memory.IsAutoDispose)
            + 4 * Flag(handle.IsAutoDispose) + 8 * Flag(memory.IsCustomAllocator)
            + 16 * Flag(handle == AllocatorManager.ConvertToAllocatorHandle(memory.ToAllocator));
        int size = memory.InitialSizeInBytes;
        memory.Dispose();
        pool.Dispose();
        return new [] { n0,n1,n2,n3,flags,size,sum };
    }

    public static int[] Buffers()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(262144, true);
        var items = new NativeList<int>(2, memory.Handle);
        for (int i=0; i<114; i++) items.Add(i);
        var view = items.AsArray();
        int* raw = (int*)NativeArrayUnsafeUtility.GetUnsafePtr(view);
        raw[113] += 4;
        int first = items[113];
        items.Dispose();
        int n0 = memory.BlocksAllocated;
        var big = memory.AllocateNativeArray<int>(65536);
        big[0] = 456;
        int n1 = memory.BlocksAllocated;
        memory.EnableBlockFree = false;
        int flag = Flag(memory.EnableBlockFree);
        var tiny = memory.AllocateNativeArray<int>(1);
        tiny[0] = 44;
        int n2 = memory.BlocksAllocated;
        int q = big[0] + tiny[0];
        memory.Rewind();
        memory.Rewind();
        int n3 = memory.BlocksAllocated;
        memory.Dispose();
        pool.Dispose();
        return new [] { n0,n1,n2,n3,first,q,flag };
    }

    public static int[] Pages()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(131072, true);
        var h = memory.Handle;
        var a = AllocatorManager.Allocate<int>(h, 32768);
        a[39] = 71;
        int n = memory.BlocksAllocated;
        int x = a[39];
        AllocatorManager.Free(h, a);
        var b = AllocatorManager.Allocate<int>(h, 24576);
        int k = memory.BlocksAllocated;
        var c = AllocatorManager.Allocate<int>(h, 12288);
        b[0] = 119;
        c[0] = b[0]+x;
        int q = c[0];
        int m = memory.BlocksAllocated;
        AllocatorManager.Free(h,b);
        AllocatorManager.Free(h,c);
        memory.Rewind();
        int opt = Flag(memory.EnableBlockFree);
        memory.Dispose();
        pool.Dispose();
        return new [] {n,k,m,x,q,opt};
    }

    public static int[] Packet()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(120000, true);
        var h = memory.Handle;
        var a = h.AllocateBlock<int>(30);
        int n=(int)a.Bytes;
        int m=(int)a.AllocatedBytes;
        int* p=(int*)a.Range.Pointer;
        p[29]=79;
        int last=p[a.Range.Items-1];
        int align=a.Alignment;
        int code=a.TryFree();
        AllocatorManager.Block x=default;
        x.BytesPerItem=2;
        x.Range.Items=6;
        x.Range.Allocator=h;
        x.Alignment=65;
        int ok=x.TryAllocate();
        int bytes=(int)x.Bytes;
        int size=x.Alignment;
        int count=x.AllocatedItems;
        x.Dispose();
        memory.Dispose();
        pool.Dispose();
        return new []{n,m,last,align,code,ok,bytes,size,count};
    }

    public static int[] Grow()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(131072, true);
        var h=memory.Handle;
        var list = new UnsafeList<int>(8,h);
        for (int i=0; i<80; i++) list.Add(i+1);
        list.RemoveAtSwapBack(7);
        int n=list.Length,tail=list[7],size=list.Capacity;
        list.Dispose();
        var indirect=UnsafeList<int>.Create(16,h);
        indirect->Add(55);
        indirect->Add(43);
        int value=(*indirect)[1];
        UnsafeList<int>.Destroy(indirect);
        var state=memory.AllocateNativeArray<byte>(131072);
        state[64]=27;
        int n1=memory.BlocksAllocated;
        int sum=state[64]+value;
        memory.Dispose();
        pool.Dispose();
        return new []{n,tail,size,sum,n1};
    }

    public static int[] Ranges()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(132000);
        var h=memory.Handle;
        int rc=h.TryAllocateBlock<short>(out var page,13);
        int n=page.Range.Items;
        int bytes=(int)page.AllocatedBytes;
        int align=page.Alignment;
        int f=Flag(page.Range.Allocator.Equals(h)) + 2*Flag(h.Equals(memory.ToAllocator));
        page.Range.Dispose();
        var r=new NativeReference<int>(7,h);
        r.Value+=4;
        int y=r.Value;
        r.Dispose();
        var q = new NativeQueue<int>(h);
        q.Enqueue(67);
        q.Enqueue(28);
        int v = q.Dequeue() + q.Count;
        q.Dispose();
        memory.Rewind();
        var map=new NativeHashMap<int,int>(8,h);
        map.Add(4,109);
        map[4]+=4;
        int x=map[4];
        map.Dispose();
        int larger=memory.InitialSizeInBytes;
        memory.Dispose();
        pool.Dispose();
        return new []{rc,n,bytes,align,f,y,v,x,larger};
    }

    public static int[] Handles()
    {
        var a = AllocatorManager.Persistent;
        var b = AllocatorManager.TempJob;
        var t = AllocatorManager.ConvertToAllocatorHandle((Allocator)0x40000004);
        int n=a.Index, r=t.Version;
        t.Version=0;
        int same=Flag(t==a);
        int q=Flag(a>b)+2*Flag(b<a)+4*Flag(a!=b)+8*Flag(!(a<=b))+16*Flag(a>=b);
        var block=a.AllocateBlock<long>(3);
        int bytes=(int)block.Bytes,align=block.Alignment,cap=block.AllocatedItems;
        block.Free();
        return new []{n,r,same,q,bytes,align,cap};
    }

    public static int[] Containers()
    {
        var pool = new AllocatorHelper<RewindableAllocator>(Allocator.Persistent);
        ref var memory = ref pool.Allocator;
        memory.Initialize(131072);
        var original=CollectionHelper.CreateNativeArray<int,RewindableAllocator>(new[]{12,21,34,41},ref memory);
        var scratch=CollectionHelper.CreateNativeArray<int,RewindableAllocator>(4,ref memory);
        scratch.CopyFrom(original);
        var copy=CollectionHelper.CreateNativeArray(scratch,memory.Handle);
        copy[2]=15;
        var index=CollectionHelper.CreateNativeParallelMultiHashMap<int,int,RewindableAllocator>(8,ref memory);
        index.Add(2,89);
        index.Add(2,56);
        index.Add(1,111);
        int n=index.CountValuesForKey(2),k=index.Count();
        int q=original[2]+scratch[2]+copy[2]+copy[0];
        CollectionHelper.Dispose(original);
        CollectionHelper.DisposeNativeArray(copy,memory.Handle);
        scratch.Dispose();
        index.Dispose();
        memory.Rewind();
        int* record=(int*)AllocatorManager.Allocate(ref memory,4,4,4);
        record[1]=87;
        int got=record[1];
        AllocatorManager.Free(memory.Handle,record);
        memory.Dispose();
        pool.Dispose();
        return new []{n,k,q,got};
    }

    public static int[] Lifetime()
    {
        RewindableAllocator a=default;
        AllocatorManager.Register(ref a,true,false,0);
        a.Initialize(262144);
        var h=a.Handle;
        int id=Flag(h.IsCustomAllocator) + 2*Flag(h.IsAutoDispose);
        var items=a.AllocateNativeArray<int>(8);
        items[2]=274;
        var b=new NativeList<int>(8,h);
        b.Add(items[2]);
        ref int x=ref b.ElementAt(0);
        x+=5;
        int q=b[0];
        b.Dispose();
        a.Rewind();
        int n=a.BlocksAllocated;
        a.Dispose();
        AllocatorManager.Unregister(ref a);
        return new []{id,q,n};
    }
}
