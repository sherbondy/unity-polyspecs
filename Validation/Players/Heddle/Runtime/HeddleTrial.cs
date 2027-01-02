using System;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class HeddleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
    public float[] samples = new float[256];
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
            case 0: Note(HeddleOperations.Slots()); break;
            case 1: Note(HeddleOperations.Movement()); break;
            case 2: Note(HeddleOperations.Views()); break;
            case 3: Note(HeddleOperations.Aliases()); break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class HeddleOperations
{
    public static int[] Slots()
    {
        int* a = stackalloc int[4];
        for (int i = 0; i < 4; i++) a[i] = 15 + i;
        var list = new UnsafePtrList<int>(8, Allocator.Persistent);
        bool initial = list.IsCreated && list.IsEmpty;
        list.Add(a);
        list.AddNoResize(a + 1);
        list.Add(a + 2);
        list[1] = a + 3;
        ref int* entry = ref list.ElementAt(2);
        entry = a + 1;
        *entry = 99;
        int n = list.Length;
        var b = list.AsReadOnly();
        var c = list.AsParallelReader();
        var output = new int[] { initial ? 1 : 0, list.Capacity, n, *list[0], *list[1], *list[2],
            list.IndexOf(a + 3), list.Contains(a + 2) ? 1 : 0, b.IndexOf(a), b.Contains(a + 1) ? 1 : 0,
            c.IndexOf(a + 3), c.Contains(a + 2) ? 1 : 0, *b.Ptr[1], *c.Ptr[2], a[1] };
        list.Dispose();
        return output;
    }

    public static int[] Movement()
    {
        int* a = stackalloc int[8];
        int** addresses = stackalloc int*[8];
        for (int i = 0; i < 8; ++i) { a[i] = i * 7; addresses[i] = a + i; }
        var view = new UnsafePtrList<int>(addresses, 3);
        var list = new UnsafePtrList<int>(16, Allocator.Persistent);
        list.AddRangeNoResize(view);
        list.AddRangeNoResize((void**)(addresses + 3), 2);
        list.AddRange(view);
        list.AddRange(addresses + 5, 3);
        list.InsertRangeWithBeginEnd(1, 3);
        list[1] = a + 4; list[2] = a + 5;
        list.RemoveAtSwapBack(7);
        list.RemoveRangeSwapBack(3, 2);
        list.RemoveAt(2);
        list.RemoveRange(4, 2);
        list.Capacity = 28;
        int previous = list.Capacity;
        list.SetCapacity(37);
        int middle = list.Capacity;
        list.TrimExcess();
        int low = list.Capacity, n = list.Length;
        list.Resize(n + 2, NativeArrayOptions.ClearMemory);
        int clear = list[n] == null && list[n+1] == null ? 1 : 0;
        list.Length = n;
        var output = new int[6+n];
        for (int i = 0; i < n; ++i) output[6+i] = *list[i];
        list.Clear();
        output[0] = previous; output[1] = middle; output[2] = low; output[3] = n;
        output[4] = clear; output[5] = list.Length;
        list.Dispose();
        return output;
    }

    public static int[] Views()
    {
        var list = UnsafePtrList<int>.Create(16, Allocator.Persistent);
        int* v = stackalloc int[3];
        int** a = stackalloc int*[3];
        for (int i = 0; i < 3; i++) { v[i] = 6 - i; a[i] = v + i; }
        var wrapped = UnsafePtrList<int>.Create(a, 3);
        var writer = list->AsParallelWriter();
        writer.AddNoResize(v + 1);
        writer.AddRangeNoResize(a, 2);
        writer.AddRangeNoResize(*wrapped);
        var ro = list->AsReadOnly();
        int[] output = new int[]{list->Length, ro.IsCreated ? 1 : 0, ro.IsEmpty ? 1 : 0,
            ro.Length, *(*list)[0], *(*list)[3], *(*list)[5], *wrapped->Ptr[2], *writer.Ptr[1]};
        UnsafePtrList<int>.Destroy(wrapped);
        UnsafePtrList<int>.Destroy(list);
        return output;
    }

    public static int[] Aliases()
    {
        int a = 31, b = 41;
        var list = new UnsafePtrList<int>(8, Allocator.Persistent);
        IntPtr x = (IntPtr)(&a);
        list.Add(in x);
        list.Add(&b);
        var source = new NativeArray<int>(4, Allocator.TempJob);
        source[2] = 83;
        int* data = (int*)NativeArrayUnsafeUtility.GetUnsafePtr(source);
        list.Add(data + 2);
        ref int* entry = ref list.ElementAt(2);
        *entry = 27;
        *list[0] = 9;
        var other = new UnsafePtrList<int>(8, Allocator.Persistent);
        other.Length = 3;
        UnsafeUtility.MemCpy(other.Ptr, list.Ptr, 3 * sizeof(int*));
        bool equal = UnsafeUtility.MemCmp(list.Ptr, other.Ptr, 3 * sizeof(int*)) == 0;
        var found = new int[] { a, b, source[2], list.Length, *other[1], *other[2],
            other.IndexOf(&a), other.Contains(data + 2) ? 1 : 0, equal ? 1 : 0 };
        var job = list.Dispose(default(Unity.Jobs.JobHandle));
        other.Dispose(job).Complete();
        source.Dispose();
        return found;
    }
}
