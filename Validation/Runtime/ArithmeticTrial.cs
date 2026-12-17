using System;
using UnityEngine;
using Unity.Mathematics;
using Unity.Collections;
using Unity.Jobs;

public sealed class ArithmeticTrial : MonoBehaviour
{
    struct Seed
    {
        public int group;
        public float phase;
        public float2 origin;
    }

    struct Growth : IJobParallelFor
    {
        [ReadOnly] public NativeArray<Seed> seeds;
        [ReadOnly] public NativeArray<float3> samples;
        [WriteOnly] public NativeArray<float4> result;
        public float rate;
        public int2 range;

        public void Execute(int row)
        {
            if (row < range.x || row >= range.y) return;
            var p = samples[row].xz;
            var total = new float3(0f);
            float sum = 0;
            for (int i = 0; i < seeds.Length; ++i)
            {
                float2 delta = p - seeds[i].origin;
                float angle = math.radians(seeds[i].phase) * rate + math.dot(delta, delta);
                float2 t = new float2(math.cos(angle), math.sin(angle));
                float factor = 1f / (seeds[i].group + 1);
                total.x += t.x * factor;
                total.y -= t.y * factor;
                total.z += math.sqrt(1 + math.lengthsq(delta));
                sum += math.dot(delta, t);
            }
            total.yx = total.xy;
            result[row] = new float4(math.normalize(total.zxy), sum);
        }
    }

    struct Score : IJobFor
    {
        [ReadOnly] public NativeArray<float4> values;
        public NativeArray<int> scores;
        public void Execute(int i)
        {
            float x = values[i].w;
            var p = new int2(i, i - 9);
            var q = p * new int2(17, 31) + 2;
            scores[i] = (q.y ^ q.x) + (int)(math.saturate(x + .5f) * 100);
        }
    }

    struct Adjustment : IJob
    {
        public NativeSlice<int> slice;
        public void Execute()
        {
            for (int i = 0; i < slice.Length; ++i)
                slice[i] += 31 - i;
        }
    }

    struct Transfer : IJob
    {
        public Matrix4x4 view;
        [ReadOnly] public NativeArray<float3> samples;
        public NativeArray<float3> output;
        public NativeArray<Matrix4x4> frames;

        public void Execute()
        {
            var bias = Matrix4x4.identity;
            bias.m00 = .75f;
            bias.m12 = -.125f;
            bias.m03 = 3f;
            bias.m32 = .03125f;
            var m = view * bias;
            frames[0] = m;
            for (int i = 0; i < samples.Length; ++i)
            {
                var p = float4.zero;
                p.xyz = samples[i];
                p.w = 1f;
                p = view * (Vector4)p;
                output[i * 4] = p.xyz;
                output[i * 4 + 1] = m.MultiplyVector(samples[i]);
                output[i * 4 + 2] = frames[0].MultiplyPoint3x4(samples[i]);
                output[i * 4 + 3] = m.MultiplyPoint(samples[i]);
            }
        }
    }

    void Matrices(NativeArray<float3> samples)
    {
        var positions = new NativeArray<float3>(samples.Length * 4, Allocator.TempJob);
        var frames = new NativeArray<Matrix4x4>(1, Allocator.TempJob);
        try
        {
            var view = Matrix4x4.TRS(new Vector3(4, -3, .25f), Quaternion.Euler(10, 27, -35), new Vector3(.4f, 2, -1));
            new Transfer { samples = samples, view = view, output = positions, frames = frames }.Schedule().Complete();
            for (int i = 0; i < samples.Length; ++i)
            {
                Vector3 p = samples[i];
                var k = i * 4;
                Vector3 q = new Vector3(.75f * p.x, p.y - .125f * p.z, p.z);
                var d = 1 + .03125f * p.z;
                var bias = q + new Vector3(3, 0, 0);
                Check(((Vector3)positions[k] - view.MultiplyPoint3x4(p)).sqrMagnitude < .00001f);
                Check(((Vector3)positions[k + 1] - frames[0].MultiplyVector(p)).sqrMagnitude < .00001f);
                Check(((Vector3)positions[k + 2] - view.MultiplyVector(bias) - new Vector3(4, -3, .25f) * d).sqrMagnitude < .00001f);
                Check(((Vector3)positions[k + 3] - view.MultiplyPoint3x4(bias / d)).sqrMagnitude < .00001f);
            }
        }
        finally { frames.Dispose(); positions.Dispose(); }
    }

    struct Snapshot : IJob
    {
        [ReadOnly] public NativeArray<int> input;
        public NativeArray<int> target;
        public void Execute()
        {
            int i = 2;
            target[0] = input[i++] - input[i];
            target[1] = input[i] + input[i];
        }
    }

    struct Revisit : IJob
    {
        public NativeSlice<int> items;
        public void Execute()
        {
            int i = 1;
            int a = items[i];
            int b = items[i] * 2;
            items[i] += 41;
            int c = items[i];
            items[0] = a + b + c;
            for (; i < items.Length; ++i)
            {
                int x = items[i];
                items[i] = x + items[i] + i;
            }
        }
    }

    // Calls with other managed code must continue to use checked dispatch.
    struct Review : IJob
    {
        public NativeArray<int> entries;
        static int Correct(int i) => i + 1;
        public void Execute() { entries[1] = Correct(entries[1]); }
    }

    public int checks;
    public string summary;
    public float sum;
    public int score;
    void Check(bool value)
    {
        if (!value) throw new InvalidOperationException("Arithmetic step " + checks);
        ++checks;
    }

    public void Evaluate()
    {
        const int Count = 128;
        var seeds = new NativeArray<Seed>(9, Allocator.TempJob);
        var samples = new NativeArray<float3>(Count, Allocator.TempJob);
        var result = new NativeArray<float4>(Count, Allocator.TempJob);
        var scores = new NativeArray<int>(Count, Allocator.TempJob);
        try
        {
            for (int i = 0; i < seeds.Length; ++i)
                seeds[i] = new Seed { origin = new float2(i * .375f, 2.5f - i), phase = (i + 3) * 62, group = i % 3 };
            for (int i = 0; i < Count; ++i)
                samples[i] = new float3(i / 16f, 9, i % 17);
            var fields = new Growth { seeds = seeds, samples = samples, result = result, rate = .7f, range = new int2(1, Count - 1) };
            var first = fields.Schedule(Count, 8);
            var second = new Score { values = result, scores = scores }.ScheduleParallel(Count, 16, first);
            var third = new Adjustment { slice = new NativeSlice<int>(scores, 3, 100) }.Schedule(second);
            new Review { entries = scores }.Schedule(third).Complete();

            float total = 0;
            int points = 0;
            for (int i = 0; i < Count; ++i)
            {
                float u = 0, v = 0, z = 0, dot = 0;
                if (i > 0 && i + 1 < Count)
                    for (int j = 0; j < seeds.Length; ++j)
                    {
                        var seed = seeds[j];
                        float x = samples[i].x - seed.origin.x;
                        float y = samples[i].z - seed.origin.y;
                        float distance = x * x + y * y;
                        float a = seed.phase * (Mathf.PI / 180f) * .7f + distance;
                        float c = Mathf.Cos(a), s = Mathf.Sin(a);
                        u -= s / (1 + seed.group);
                        v += c / (1 + seed.group);
                        z += Mathf.Sqrt(1 + distance);
                        dot += c * x + s * y;
                    }
                float scale = z == 0 ? 0 : 1f / Mathf.Sqrt(u * u + v * v + z * z);
                var item = result[i];
                Check(Mathf.Abs(item.x - z * scale) < .00005f && Mathf.Abs(item.y - u * scale) < .00005f &&
                    Mathf.Abs(item.z - v * scale) < .00005f && Mathf.Abs(item.w - dot) < .001f);
                int expected = ((31 * (i - 9) + 2) ^ (17 * i + 2)) + (int)(Mathf.Clamp01(dot + .5f) * 100);
                if (i >= 3 && i < 103) expected += 34 - i;
                if (i == 1) ++expected;
                Check(scores[i] == expected);
                total += item.w;
                points += scores[i];
            }
            var snapshot = new NativeArray<int>(2, Allocator.TempJob);
            try
            {
                new Snapshot { input = scores, target = snapshot }.Run();
                Check(snapshot[0] == scores[2] - scores[3]);
                Check(snapshot[1] == 2 * scores[3]);
            }
            finally { snapshot.Dispose(); }
            Matrices(samples);
            int before = scores[4], after = scores[8];
            new Revisit { items = new NativeSlice<int>(scores, 3, 6) }.Run();
            Check(scores[3] == before * 4 + 41);
            Check(scores[4] == (before + 41) * 2 + 1);
            Check(scores[8] == after * 2 + 5);
            sum = total;
            score = points;
            summary = "Arithmetic PASS";
        }
        finally
        {
            scores.Dispose(); result.Dispose(); samples.Dispose(); seeds.Dispose();
        }
    }
    void Start() => Evaluate();
}
