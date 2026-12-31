using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using Unity.Burst;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StridesTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[6000];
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

    // Preserve a rolling row of 32-bit height samples while two neighboring
    // systems exchange the bounds through the same shared key.
    struct TerrainKey { }
    struct Far { }
    struct Near { }
    struct Extent
    {
        public int first, last, total;
    }
    unsafe void Update()
    {
        if (complete) return;
        var a = SharedStatic<Extent>.GetOrCreate<TerrainKey, Near>();
        var b = SharedStatic<Extent>.GetOrCreate<TerrainKey, Far>();
        var view = SharedStatic<Extent>.GetOrCreate<TerrainKey, Near>();
        if (stage == 0) { a.Data = default; b.Data = default; }
        Note(a.Data.total); Note(b.Data.total);
        const int n = 12;
        int size = UnsafeUtility.SizeOf<int>(), bytes = size * n;
        var p = (byte*)UnsafeUtility.Malloc(bytes * 2, 16, Allocator.Temp);
        try
        {
            UnsafeUtility.MemClear(p, bytes * 2);
            for (int i = 0; i < n; i++)
                UnsafeUtility.ArrayElementAsRef<int>(p, i) = stage * 100 + i;
            UnsafeUtility.MemCpy(p + bytes, p, bytes);
            Check(UnsafeUtility.MemCmp(p, p + bytes, bytes) == 0, "Cloned strip");
            int distance = (1 + stage % 7) * size;
            if ((stage & 1) == 0)
            {
                UnsafeUtility.MemMove(p + distance, p, bytes - distance);
                UnsafeUtility.MemClear(p, distance);
            }
            else
            {
                UnsafeUtility.MemMove(p, p + distance, bytes - distance);
                UnsafeUtility.MemClear(p + bytes - distance, distance);
            }
            ref int sample = ref UnsafeUtility.AsRef<int>(p + size * (stage % n));
            sample += 37;
            a.Data.first = UnsafeUtility.ReadArrayElement<int>(p, 0);
            b.Data.last = UnsafeUtility.ReadArrayElement<int>(p + bytes, n - 1);
            for (int j = 0; j < n; j++)
            {
                var value = UnsafeUtility.ReadArrayElement<int>(p, j);
                var held = UnsafeUtility.ReadArrayElement<int>(p + bytes, j);
                Note(value); Note(held);
                view.Data.total += value; b.Data.total += held;
            }
            Check(UnsafeUtility.MemCmp(p, p + bytes, bytes) != 0, "Changed strip");
            Check(view.Data.total == a.Data.total && b.Data.last == stage * 100 + 11, "Shared views");
            Note(view.Data.first); Note(view.Data.total); Note(b.Data.last); Note(b.Data.total);
        }
        finally { UnsafeUtility.Free(p, Allocator.Temp); }
        End();
        complete = stage == sections.Length;
    }
}
