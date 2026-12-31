using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Jobs;
using Unity.Collections;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CanalsTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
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

    // Flood fill a changing canal map. Queue entries and map values share
    // cell IDs with the input slice. Run the same job both ways.
    struct Flow : IJob
    {
        public int source;
        [ReadOnly] public NativeArray<int> terrain;
        public NativeArray<int> depth;
        public void Execute()
        {
            var queue = new NativeQueue<int>(Allocator.Temp);
            var seen = new NativeHashMap<int, int>(terrain.Length, Allocator.Temp);
            queue.Enqueue(source);
            seen.Add(source, 0);
            while (queue.TryDequeue(out int k))
            {
                if (!seen.TryGetValue(k, out int cost)) continue;
                depth[k] = cost;
                int x = k % 10, y = k / 10;
                for (int dir = 0; dir < 4; dir++)
                {
                    int u = x + (dir == 0 ? 1 : dir == 1 ? -1 : 0);
                    int v = y + (dir == 2 ? 1 : dir == 3 ? -1 : 0);
                    if (u < 0 || v < 0 || u >= 10 || v >= 7) continue;
                    int neighbor = v * 10 + u;
                    if (terrain[neighbor] == 0 && seen.TryAdd(neighbor, cost + 1)) queue.Enqueue(neighbor);
                }
            }
            seen.Dispose(); queue.Dispose();
        }
    }

    void Update()
    {
        if (complete) return;
        int n = 70;
        int[] land = new int[n], initial = new int[n];
        for (int k = 0; k < n; k++)
        {
            initial[k] = -1;
            land[k] = (k % 10 == 4 && k / 10 != stage % 7 || k % 10 == 7 && k / 10 == stage % 5) ? 1 : 0;
        }
        var a = new NativeArray<int>(n + 4, Allocator.TempJob);
        var terrain = a.GetSubArray(2, n);
        terrain.CopyFrom(land);
        var b = new NativeArray<int>(n, Allocator.TempJob);
        var c = new NativeArray<int>(n, Allocator.TempJob);
        b.CopyFrom(initial);
        new NativeSlice<int>(c).CopyFrom(b);
        int start = (stage % 7) * 10 + stage % 3;
        var job = new Flow { terrain = terrain, source = start, depth = b };
        job.Run();
        var run = new Flow { terrain = terrain, source = start, depth = c };
        var h = run.Schedule();
        var copy = h;
        Check(h.Equals(copy) && !(copy != h), "Job identity");
        JobHandle.ScheduleBatchedJobs();
        h.Complete();
        int wet = 0, path = 0;
        for (int j = 0; j < n; j++)
        {
            Check(b[j] == c[j] && (land[j] == 0 || c[j] == -1), "Flow agreement");
            if (c[j] >= 0) wet++;
            path += c[j] * (j + 1);
            Note(c[j]);
        }
        Check(c[start] == 0 && a[0] == 0 && a[n + 2] == 0 && wet > 0, "Headwater");
        Note(wet); Note(path);
        a.Dispose(); b.Dispose(); c.Dispose();
        End();
        complete = stage == sections.Length;
    }
}
