using System;
using UnityEngine;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;

namespace PolySpecs.Checks
{
    public sealed class JobProbe : MonoBehaviour
    {
        struct Seed : IJob
        {
            public NativeArray<float> numbers;
            public int count;
            public void Execute()
            {
                for (int i=0; i<numbers.Length; i++) numbers[i] = i * .5f + count;
                count++;
            }
        }

        struct Shift : IJobFor
        {
            public NativeArray<float> numbers;
            public float amount;
            public void Execute(int i) => numbers[i] += amount;
        }

        struct WriteSines : IJobParallelFor
        {
            [ReadOnly] public NativeArray<float> numbers;
            [WriteOnly] public NativeArray<float2> positions;
            public void Execute(int index)
            {
                math.sincos(numbers[index], out float s, out float c);
                positions[index] = new float2(s,c);
            }
        }

        struct Accumulate : IJob
        {
            [ReadOnly] public NativeArray<float2> positions;
            public NativeReference<float2> sum;
            public void Execute()
            {
                float2 s = float2.zero;
                foreach (var p in positions) s += p;
                sum.Value = s;
            }
        }

        [NonSerialized] public float[] facts = new float[180];
        [NonSerialized] public int used;
        void Mark(float n) => facts[used++] = n;

        void Start()
        {
            var numbers = new NativeArray<float>(19, Allocator.TempJob);
            var samples = new NativeArray<float2>(numbers.Length, Allocator.TempJob);
            var result = new NativeReference<float2>(Allocator.TempJob);
            var seed = new Seed { numbers = numbers, count = 2 };
            seed.Run();
            Mark(seed.count);
            seed.RunByRef();
            Mark(seed.count);
            var change = new Shift { numbers = numbers, amount = -3.5f };
            change.Run(numbers.Length);
            foreach (var x in numbers) Mark(x);
            var a = seed.Schedule();
            var b = change.ScheduleParallel(numbers.Length, 3, a);
            var sample = new WriteSines { numbers = numbers, positions = samples };
            var c = sample.Schedule(samples.Length, 4, b);
            var d = new Accumulate { positions = samples, sum = result }.Schedule(c);
            JobHandle.ScheduleBatchedJobs();
            var e = JobHandle.CombineDependencies(c, d);
            e.Complete();
            Mark(e.IsCompleted ? 1 : 0);
            Mark(c.IsCompleted ? 1 : 0);
            Mark(result.Value.x);
            Mark(result.Value.y);
            foreach (var p in samples) { Mark(p.x); Mark(p.y); }
            var dependency = change.Schedule(numbers.Length, b);
            var tail = sample.ScheduleByRef(numbers.Length, 7, dependency);
            var handles = new NativeArray<JobHandle>(2, Allocator.Temp);
            handles[0] = tail;
            handles[1] = e;
            JobHandle.CompleteAll(handles);
            handles.Dispose();
            foreach (var p in samples) { Mark(p.x); Mark(p.y); }
            var f = numbers.Dispose(tail);
            var g = samples.Dispose(tail);
            JobHandle.CompleteAll(ref f, ref g);
            result.Dispose();
            Mark(numbers.IsCreated ? 1 : 0);
            Mark(samples.IsCreated ? 1 : 0);
            Mark(result.IsCreated ? 1 : 0);
        }
    }
}
