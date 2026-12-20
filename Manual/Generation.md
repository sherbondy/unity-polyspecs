# Seeded placement and fixed storage

Generate the same field of 64 cubes every time a scene starts. Each cube gets its own random sequence. Changing how one cube uses its sequence leaves the others alone.

![Lens Studio preview of a seeded field of mint and blue cubes generated in C#](../docs/public/images/seed-field.jpg)

## Build the field

1. Open a 3D scene with the [bridge installed](Install.md). The example also uses Unity Collections, Jobs and Mathematics. Reference the corresponding assemblies if you use a custom assembly definition.
2. Place a perspective camera at `(0, 0, -1.45)` with zero rotation. Add an empty GameObject named **Seed field** at the origin.
3. Save the following code as `SeededField.cs` and attach it to **Seed field**. Press Play twice. Compare the first and last child in the Hierarchy across runs.
4. Select **Tools / PolySpecs / Build and Preview**, analyze a standalone build, then [preview in Lens Studio](Start.md#3-build-and-inspect). You should see a tilted cloud of small cubes. Each cube reuses the same source mesh.

```csharp
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;
using Rng = Unity.Mathematics.Random;

public sealed class SeededField : MonoBehaviour
{
    const int Count = 64;
    public uint seed = 41000u;

    struct Place : IJobParallelFor
    {
        public uint seed;
        [WriteOnly] public NativeArray<float3> positions;
        [WriteOnly] public NativeArray<quaternion> rotations;
        [WriteOnly] public NativeArray<int> colors;

        public void Execute(int i)
        {
            var rng = Rng.CreateFromIndex(seed + (uint)i);
            float3 direction = rng.NextFloat3Direction();
            positions[i] = direction * rng.NextFloat(.12f, .48f);
            rotations[i] = rng.NextQuaternionRotation();
            colors[i] = rng.NextInt(1, 5);
        }
    }

    void Start()
    {
        if (seed > uint.MaxValue - Count)
        {
            Debug.LogWarning("Choose a smaller seed.");
            return;
        }

        using var points = new NativeArray<float3>(Count, Allocator.TempJob);
        using var turns = new NativeArray<quaternion>(Count, Allocator.TempJob);
        using var shades = new NativeArray<int>(Count, Allocator.TempJob);
        var job = new Place
        {
            seed = seed, positions = points, rotations = turns, colors = shades
        };
        job.Schedule(Count, 7).Complete();

        var frame = new AffineTransform(new float3(.03f, .01f, .02f),
            quaternion.RotateX(.12f), new float3(.47f, .9f, .58f));
        for (int i = 0; i < Count; i++)
        {
            var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.transform.SetParent(transform, false);
            cube.transform.localPosition = math.transform(frame, points[i]);
            cube.transform.localRotation = turns[i];
            cube.transform.localScale = Vector3.one * (.012f + .0045f * shades[i]);
            cube.GetComponent<MeshRenderer>().material.color =
                Color.HSVToRGB(.40f + .045f * shades[i], .68f, 1f);
        }
    }
}
```

The job writes data. The loop creates Unity objects after `Complete()`. Keep that separation even though the [standalone scheduler](Compute.md#schedule-bounded-work) runs jobs synchronously. The [packaged example](../Validation/simulator/kit-field.json) checks all 64 poses against the Unity recording.

### Move between Mathematics and engine types

Assign the job's `float3` and `quaternion` directly to `Transform.localPosition` and `localRotation`. Both assignments copy the value. The C# conversion leaves the components of a quaternion unchanged. Normalize a rotation before assigning it if your calculation can produce a non-unit quaternion.

| Mathematics value | UnityEngine value |
| --- | --- |
| `float2`, `float3`, `float4` | `Vector2`, `Vector3`, `Vector4` |
| `int2`, `int3` | `Vector2Int`, `Vector3Int` |
| `quaternion` | `Quaternion` |
| `float4x4` | `Matrix4x4` |

In Unity 6.7 you can assign these pairs in either direction. Keep grid keys as integers to preserve large coordinates. For a transform matrix, `c3` contains the fourth column, including the translation. See the [C# comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ConversionTrial.cs) and [Simulator result](../Validation/simulator/conversion.json).

### Choose a sequence

- [Random.CreateFromIndex](https://polyspecs.dev/bindings/unity-mathematics/#type-unity-mathematics-random--CreateFromIndex) accepts zero. Reserve `uint.MaxValue`. The example checks the full range of 64 indices before scheduling.
- When constructing `new Rng(seed)` directly, supply a nonzero seed. Copying the struct copies its current state. Pass it by `ref` to advance the caller’s sequence. For a saved game, store the state after drawing and restore the state field when resuming.
- Keep the draw order stable. Inserting a call before `NextFloat` changes all later results for that index. Use a stable object ID if the order of the objects can change.
- [math.hash](https://polyspecs.dev/bindings/unity-mathematics/#type-unity-mathematics-math--hash) depends on its input type. The build includes only the reachable variants. For repeatable IDs, keep the type, package version and input bits fixed.

The [sequence comparison](../Validation/random.json) checks 7,296 draws across 128 streams. All 7,424 recorded states matched, including the initial states. Components of directions and orientations differed by less than 0.00000009 in this test. The [scene check](../Validation/simulator/seed.json) adds transform products, a collapsed axis, hashes, copied sequences and text. Check [math.pseudoinverse](https://polyspecs.dev/bindings/unity-mathematics/#type-unity-mathematics-math--pseudoinverse) with your own scales and near-singular inputs.

## Check a string before storing it

A `FixedString32Bytes` holds up to 29 UTF-8 bytes. Two bytes store the length and one holds the terminator. Try **Exact fit** and **Split boundary**. The inspector runs the same truncating copy as a standalone Lens, locally in your browser.

The example ending in 雪 has 28 ASCII digits followed by a three-byte character. The last character cannot fit. The truncating copy stores all 28 digits and leaves one byte spare.

| Operation | If the text exceeds capacity |
| --- | --- |
| `CopyFromTruncated` | Keeps a prefix ending on a complete UTF-8 character and reports truncation |
| `CopyFrom` from a managed string | Clears the destination and reports a copy error |
| `Append` with one string | Keeps the existing contents and reports overflow |

Check return codes when storing scores, chat labels or save keys. Two labels can have the same prefix. Keep a separate identifier so truncating a label cannot overwrite another entry. Indexing and ranges count **bytes**. Use `foreach` or `Read(ref offset)` to step through Unicode scalars. A visible symbol can contain several scalars.

The [inline storage test](../Validation/simulator/fixed.json) covers the 32, 64, 128, 512 and 4096 byte families. It checks selected conversions, basic formatting, ASCII case changes and sorting. Complex format strings, locale-specific output and the handling of malformed input can still differ from Unity.

## Choose storage by lifetime

| Need | Start with | Common mistake |
| --- | --- | --- |
| A short name or a small value list | [Fixed strings and lists](https://polyspecs.dev/bindings/unity-collections/) | Assigning an inline container copies the values. Mutating the copy leaves the original intact. |
| Membership or lookup by key | [NativeHashMap](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativehashmap-2) or `NativeHashSet` | Iteration order is unsuitable for deterministic game logic. Sort a snapshot when order matters. |
| Several results per key | `NativeParallelMultiHashMap` | After a mutation collect a new iterator. Reserve enough capacity before using a parallel writer. |
| First-in, first-out work | `NativeQueue` or `NativeRingQueue` | A ring queue is bounded. Handle a failed enqueue explicitly. |
| Ordered data and searches | [NativeSortExtension](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativesortextension) | Sort before binary search. A negative search result encodes the insertion index as its bitwise complement. |

[Native storage](Compute.md#choose-an-owner) shares a handle across copies. Dispose each owning allocation once, including independent key or value snapshots. Reacquire a list view or sort job after a resize. Pass a struct that implements `IComparer<T>` to sort by a custom key. Keep the same comparer for binary search. [Unity’s Jobs101 sample](Jobs.md) sorts targets along one axis before selecting the nearest point. Parallel writers run on one Lens script thread.

**Queue indexing in Collections 2.5.7** can expose an earlier dequeued item through the read-only indexer while the storage block is still retained. Use `Peek` or `ToArray` for the current logical head. The bridge checks the installed package’s behavior during export for that read-only path. The [container comparison](../Validation/simulator/table.json) includes the block transition.

The [Unity Collections namespace](https://polyspecs.dev/bindings/unity-collections/) lists individual types and methods with links to the package reference. Bounds checks, disposal checks and fixed capacities work in portable storage. [Typed pointers and unsafe views](Compute.md) can address memory the Lens owns. Check alignment and reacquire each view after resizing. Addresses from a native plug-in and job worker timing cannot carry over to a Lens.
