# Run Unity’s Jobs101 scenes

A seeker moves past several targets. Which one is closest on this frame? Run [Unity’s four versions of the search](https://github.com/Unity-Technologies/EntityComponentSystemSamples/tree/5f77d4d2ac20d9367506e2ec49bd5618cd21756c/Dots101/Jobs101) with the same starting positions. Use the comparison below to follow a single seeker as the game updates.

## Find the nearest target

Start with **Sorted targets** and move through the recorded frames. Change the seeker to see when the nearest point changes. Switch to **Single job** to compare the same query before sorting.

## Build the sample

1. [Set up Unity 6.7](Install.md) and add the bridge. Keep the Unity project separate from your PolySpecs checkout. Enable **Allow ‘unsafe’ Code** if you are importing the Boids job along with the scenes.
2. Get [EntityComponentSystemSamples](https://github.com/Unity-Technologies/EntityComponentSystemSamples/tree/5f77d4d2ac20d9367506e2ec49bd5618cd21756c) at the pinned revision. From the PolySpecs checkout, run the command below with the two paths on your computer. The destination folder must be new.
3. Open **Assets / JobsSource / Step2 / Step2_SingleThreadedJob**. On the Spawner, set **Num Seekers** to **20**, **Num Targets** to **36** and **Bounds** to **84, 70**. Save a copy of the scene. Make the same changes in each scene you plan to compare.
4. Run **Analyze** and build a [standalone game screen](Build.md). Open `PolySpecs.esproj` in Lens Studio. Confirm that both groups move. To draw lines during gameplay, use a [LineRenderer](Rendering.md). Unity’s `Debug.DrawLine` is a debugging aid.

```sh
node tools/jobs-sources.mjs /path/to/EntityComponentSystemSamples /path/to/MyGame/Assets/JobsSource
```

The import verifies [41 files](../Validation/jobs101.json) before it writes any files. It preserves the scene and prefab references. The test changes three Spawner fields in each scene and keeps the scripts unchanged. The original scenes spawn 1,000, 1,000, 5,000 and 10,000 actors **per group**, respectively. The measurements above apply only to the smaller population.

## Choose the work to schedule

| Scene | What changes | What to check |
| --- | --- | --- |
| Step 1 | Each seeker scans the targets from `Update`. | The 56 actors move through the same positions. |
| Step 2 | An `IJob` writes into a [NativeArray](Compute.md#choose-an-owner). | Complete the handle before consuming the result. |
| Step 3 | An `IJobParallelFor` processes one seeker per index. | Each index writes to a separate output cell. |
| Step 4 | A sort job orders the targets by X. The search uses a binary search and scans both sides. | Pass the sort handle to the query. Use the returned position, since the sort can change the target index. |

The Lens runs supported jobs synchronously on its script thread. Batch sizes affect how the work is divided. A parallel schedule alone cannot make the search faster here. Reducing the number of candidates can. See [scheduling and dependencies](Compute.md#schedule-bounded-work).

## Collect a variable number of hits

Use a [NativeStream](https://docs.unity.com/en-us/engine/6000.7/script-reference/unity/collections/nativestream) when each index can emit zero or more records. Give each writer its own index. Read fields in the order and types used to write them. In this example one item is one integer.

```csharp
using Unity.Collections;
using Unity.Jobs;

struct Collect : IJobParallelFor
{
    [ReadOnly] public NativeArray<int> Scores;
    public NativeStream.Writer Hits;

    public void Execute(int i)
    {
        Hits.BeginForEachIndex(i);
        if (Scores[i] > 0) Hits.Write(Scores[i]);
        Hits.EndForEachIndex();
    }
}

static class Round
{
    public static int Total(NativeArray<int> scores)
    {
        if (scores.Length == 0) return 0;
        var stream = new NativeStream(scores.Length, Allocator.TempJob);
        try
        {
            var work = new Collect { Scores = scores, Hits = stream.AsWriter() };
            work.Schedule(scores.Length, 4).Complete();
            var reader = stream.AsReader();
            int sum = 0;
            for (int i = 0; i < scores.Length; i++)
            {
                int count = reader.BeginForEachIndex(i);
                for (int j = 0; j < count; j++) sum += reader.Read<int>();
                reader.EndForEachIndex();
            }
            return sum;
        }
        finally { stream.Dispose(); }
    }
}
```

## Keep storage valid

- Use [NativeList](https://docs.unity.com/en-us/engine/6000.7/script-reference/unity/collections/nativelist1) for a growing range. Acquire a fresh array, span or pointer after an operation that might move the buffer. Pass the producer handle to a deferred job.
- Use `NativeText` to share a resizable UTF-8 buffer. Use `FixedString` for a bounded value copied with a struct. Indexing the bytes of a string differs from iterating Unicode code points.
- Implement `IEquatable<T>` and a consistent `GetHashCode` for custom map keys. Avoid depending on hash iteration order. In a multimap, several entries can legitimately share the same key.
- Use `DataStreamWriter` and `DataStreamReader` for packets. Match byte order, packed format, compression model and baseline on both sides. Check `HasFailedWrites` and `HasFailedReads` before accepting a packet.
- Dispose the owner after its last consumer. A view can share live storage and still outlive it by mistake. The Lens checks access to its own memory. It cannot follow an address from another process or call a Unity allocator plugin.

## Interpret the comparison

The reference is a Unity 6.7 macOS player. Each run spans 180 updates and uses Unity’s original seed of 123. Nine snapshots contain all 56 actor poses. For the three job variants the recorder also captures all 56 inputs at those frames and every selected point on all 180 frames. The verifier checks for an actual nearest target at every snapshot. The maximum permitted position difference from Unity is 1 mm.

In Lens Studio all 10,800 selected points matched the Unity player exactly. The verifier compared 14,328 vectors in total. The four runs averaged 28.64 to 28.78 fps. Use these [raw measurements](../Validation/simulator/seek4.json) to check the sorted search on your machine. Each scene ran on its own.

The [storage trial](../Validation/Runtime/StreamTrial.cs) also exercises a custom job producer from Unity’s Boids sample. Only that job and the four search scenes enter the comparison. The full Entities package, native Burst execution, parallel worker scheduling and the original population sizes remain outside these results. [Reproduce the comparisons](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#jobs101-and-collection-storage).
