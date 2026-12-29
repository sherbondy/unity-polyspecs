using System;
using UnityEngine;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CaliperTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[4096];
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

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    struct Counter
    {
        public int score;
        public float scale;
        public Vector2 offset;
        public float Apply(int amount)
        {
            score += amount;
            offset.x += amount * scale;
            offset.y -= amount;
            return score * scale;
        }
    }

    static int Increment(ref int value, int add)
    {
        value += add;
        return value;
    }

    static Vector3 Place(ref Vector3 aim, Vector3 delta)
    {
        aim += delta;
        return aim;
    }

    static unsafe int Compare<T>(T a, T b) where T : unmanaged, IComparable<T>
    {
        T* first = &a;
        T* second = &b;
        return first->CompareTo(*second);
    }

    static unsafe int ReadScalar(float* a, float* b) => a->CompareTo(*b);
    static unsafe bool EqualScalar(int* a, int* b) => a->Equals(*b);

    unsafe void Update()
    {
        if (complete) return;
        const int n = 9;
        var numbers = stackalloc float[n];
        var integers = stackalloc int[n];
        for (int i = 0; i < n; i++)
        {
            numbers[i] = (i - 4) * .125f * (stage + 1);
            integers[i] = (i - 4) * 41 - stage;
        }
        for (int i = 0; i < n; i++)
        {
            int j = (i + stage) % n;
            switch (stage)
            {
                case 0:
                case 1:
                    Note(ReadScalar(numbers + i, numbers + j));
                    Note(numbers[i].Equals(numbers[j]));
                    Note(numbers[i].CompareTo(numbers[4]));
                    Note(EqualScalar(integers + i, integers + j));
                    Note(integers[i].CompareTo(integers[4]));
                    Check(ReadScalar(numbers + i, numbers + j) == numbers[i].CompareTo(numbers[j]), "Scalar receiver");
                    break;
                case 2:
                    Note(Compare(integers[i], integers[j]));
                    Note(Compare(numbers[i], numbers[j]));
                    Note(Compare((short)integers[i], (short)integers[j]));
                    Note(Compare((byte)(i + 1), (byte)(j + 1)));
                    Note(Compare((double)numbers[i], (double)numbers[j]));
                    break;
                case 3:
                    Note(Increment(ref *(integers + i), j));
                    Note(integers[i]);
                    ref int alias = ref integers[i];
                    Note(Increment(ref alias, 2));
                    Note(*((int*)UnsafeUtility.AddressOf(ref alias)));
                    break;
            }
        }
        if (stage == 4)
        {
            var points = stackalloc Vector3[n];
            for (int i = 0; i < n; i++)
            {
                var point = points + i;
                point->Set(i, numbers[i], -i);
                Note(*point);
                Note(Place(ref *point, new Vector3(1,2,-1)));
                Note(points[i]);
                Check(point->x == i + 1, "Vector mutation");
            }
        }
        if (stage == 5)
        {
            var records = stackalloc Counter[n];
            for (int i = 0; i < n; i++)
            {
                records[i] = new Counter { score = i, scale = .25f, offset = new Vector2(i, -i) };
                var record = records + i;
                Note(record->Apply(1 - i));
                Note(record->score);
                Note(record->offset);
                Note(Increment(ref record->score, 3));
                Note(records[i].score);
                Check(records[i].score == 4, "Struct field alias");
            }
        }
        if (stage == 6)
        {
            var buffer = new NativeArray<int>(n, Allocator.Temp);
            try
            {
                var p = (int*)NativeArrayUnsafeUtility.GetUnsafePtr(buffer);
                for (int i = 0; i < n; i++)
                {
                    p[i] = integers[i];
                    Note(p[i].CompareTo(0));
                    Note(Increment(ref p[i], 11));
                    Note(buffer[i]);
                    buffer[i] = buffer[i] * 2;
                    Note(p[i]);
                    Check(p[i] == 2 * (integers[i] + 11), "Native array alias");
                }
            }
            finally { buffer.Dispose(); }
        }
        if (stage == 7)
        {
            var limits = new MipmapLimitDescriptor(true, "Interfaces");
            var bounds = new Bounds(new Vector3(1,2,3), new Vector3(4,6,8));
            var area = new Rect(-2,5,24,16);
            Note(limits.useMipmapLimit); Note(limits.groupName == "Interfaces");
            Note(bounds.min); Note(bounds.max); Note(area); Note(area.center);
            Check(bounds.Contains(Vector3.zero), "Constructed value");
            complete = true;
        }
        End();
    }
}
