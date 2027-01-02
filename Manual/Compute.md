# Collections, math and jobs

Use familiar Unity data structures to build a mesh, move objects along a curve or change particles in a standalone Lens. The exporter includes the supporting code when it encounters a call that needs it.

For [compute shaders and GPU readback](GPU.md) use a native module. For continuations and timers see [tasks and async code](Async.md).

For a small game example, [generate a field from a seed](Generation.md) and inspect a label’s UTF-8 byte budget. To compare two third-party components, [replay a path follower and a 2D controller](Projects.md#compare-movement-step-by-step).

## Replay a path job

Drag the frame control to compare Unity Play Mode with the exported program. A sphere follows the solid path. Three particles start at different heights and converge. An open circle marks a Unity position. The smaller dot inside it marks the exported position.

The graph shows the largest three-dimensional position difference among the four objects on each frame. One scene unit is one meter here. The graph uses micrometers to make small numerical differences visible. These are synthetic coordinates in a test scene. They say nothing about tracking accuracy.

The test uses the original [VfxFollowPath and relay scripts](https://github.com/Unity-Technologies/Unity-Atrio-Demo/tree/6700475f4f5b2bb85e1b3c4aa7a5e3ad8b09e925/Assets/VFX/Scripts) from Unity’s Atrio demo. A parallel-for job samples a Catmull–Rom path. The follower reads that table and a particle job uses a separate custom-data stream to remember each launch position.

- [Compare 128 frames](../Validation/path-motion.json) at the same time steps. The replay uses the packaged JavaScript on a desktop with our own input points. The saved coordinates round to eight decimal places.
- [Inspect the Simulator run](../Validation/simulator/path.json). It checks the 256 four-component samples and interpolated positions at the Simulator’s own times.
- This case uses one destination and disables path noise. The original Atrio scenes, lighting and performance on SPECS remain unverified.

## Check a procedural mesh

[Formation](../Validation/simulator/formation.json) exercises vector and quaternion operations while moving a set of transforms. [Valley](../Validation/simulator/valley.json) samples Unity Mathematics noise, including periodic functions. Feed both players the same coordinates and random state. Compare floats with a tolerance before using them to pick a branch or a grid cell. A last-bit change near a threshold can select another tile.

To combine repeated scenery, give each `CombineInstance` the transform from its local coordinates into the destination mesh. Set it to `destination.worldToLocalMatrix * source.localToWorldMatrix`. Keep the source meshes readable. Call [Mesh.CombineMeshes](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Mesh.CombineMeshes.html) with `mergeSubMeshes` false when materials must stay separate. Verify the material slots and bounds before hiding the originals. The [geometry recording](../Validation/simulator/geometry.json) includes nonuniform scale, empty inputs and lightmap coordinates.

## Build a triangle from a list

Start in a 3D project with the [bridge installed](Install.md). For the Unity 6.7 API recordings use Collections 6.7 and Mathematics 1.4. For a custom assembly, reference `Unity.Collections` and `Unity.Mathematics` when using their types.

1. Place an empty GameObject at the origin. Set a perspective camera at `(0, 0, -1.5)` with zero rotation.
2. Add a **Mesh Filter** and **Mesh Renderer**. On a child named **Outline**, add a **Line Renderer**. Put the child at local position `(0, 0, -0.002)`. Assign a mint unlit material to the mesh and a yellow one to the line. Set the line width to 0.012.
3. Save the script as `TriangleStrip.cs` and attach it to the parent. Press Play. The first three points define a triangle. The fourth closes its outline.
4. Open **Tools / PolySpecs / Build and Preview**. Analyze a standalone build and [open its project in Lens Studio](Start.md#3-build-and-inspect).

```csharp
using Unity.Collections;
using UnityEngine;

public sealed class TriangleStrip : MonoBehaviour
{
    Mesh generated;

    void Start()
    {
        using var points = new NativeList<Vector3>(4, Allocator.Temp);
        points.Add(new Vector3(-0.24f, -0.18f, 0));
        points.Add(new Vector3(0, 0.22f, 0));
        points.Add(new Vector3(0.24f, -0.18f, 0));
        points.Add(points[0]);

        var vertices = points.AsArray();
        generated = new Mesh();
        generated.SetVertices(vertices, 0, 3);
        generated.triangles = new[] { 0, 1, 2 };
        generated.RecalculateNormals();
        GetComponent<MeshFilter>().sharedMesh = generated;

        var line = GetComponentInChildren<LineRenderer>();
        line.useWorldSpace = false;
        line.positionCount = vertices.Length;
        line.SetPositions(vertices);
    }

    void OnDestroy()
    {
        if (generated) Destroy(generated);
    }
}
```

![Lens Studio Preview of the collection test. A mint triangle and the yellow outline built from the same four points.](../docs/public/images/buffers-preview.jpg)

[See the guide script run in the Simulator](../Validation/simulator/kit-triangle.json) after installing the downloadable packages in a separate project. The [collection test](../Validation/simulator/buffers.json) also reads the line back into a slice of a larger array. It checks 184 Unity values, including the untouched entries on both sides of the slice.

## Work with a grid

Try [Lightwell](Lightwell.md). A queue holds the next squares to check. A set prevents a second visit to the same square, even if the path loops back on itself. Use integer coordinates for cell identity and floats for the animation between cells.

```csharp
var field = new RectInt(-2, -2, 5, 5);
var seen = new HashSet<Vector2Int>();
var next = new Queue<Vector2Int>();
next.Enqueue(Vector2Int.zero);
seen.Add(Vector2Int.zero);
var steps = new[] { Vector2Int.up, Vector2Int.right, Vector2Int.down, Vector2Int.left };
while (next.TryDequeue(out var cell))
{
    foreach (var step in steps)
    {
        var neighbor = cell + step;
        if (field.Contains(neighbor) && seen.Add(neighbor))
            next.Enqueue(neighbor);
    }
}
// All 25 cells are reachable on an empty board.
```

Use `System.Collections.Generic` and `UnityEngine`. [RectInt](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/RectInt.html) includes its minimum edge and excludes its maximum. The five columns above run from −2 through 2. To walk a three-dimensional grid, use `BoundsInt.allPositionsWithin`. Both position enumerators advance x first.

- A stored `Vector2Int` or `Vector3Int` key is a copy. Editing the source variable leaves the key intact. Keep the same equality comparer for lookups.
- Use a stack for undo. `TryPop` and `TryPeek` return false when empty. `Queue<T>.ToArray()` starts with the oldest entry. `Stack<T>.ToArray()` starts with the newest.
- A dictionary’s key and value views follow mutations. Save a copy before changing a collection inside a loop that enumerates it. If order determines gameplay, use an explicitly ordered list.

Browse the [managed collection bindings](https://polyspecs.dev/bindings/system-collections-generic/) for individual operations.

## Share one value across jobs

A [SharedStatic](https://polyspecs.dev/bindings/unity-burst/) gives managed code and supported jobs access to the same bytes. Use a distinct context type for each layout. Add a second type to separate values within that context.

```csharp
using Unity.Burst;

static class RoundState
{
    private struct Session { }
    private struct Points { }
    private static readonly SharedStatic<int> Score =
        SharedStatic<int>.GetOrCreate<Session, Points>();

    public static void Reset() => Score.Data = 0;
    public static void Award(int value) => Score.Data += value;
    public static int Read() => Score.Data;
}
```

Call `RoundState.Reset()` at the start of a round. The store lives for the standalone runtime and starts at zero. The bridge takes context hashes from Unity at export. The context and optional subcontext select the storage. A second request with the same keys must have the same byte size. Types used for a dynamic lookup must be retained in the export.

Keep a numeric job handle in a typed `ref IntPtr` or `ref UIntPtr`. Shared handle storage accepts integers in the JavaScript safe integer range (−9,007,199,254,740,991 through 9,007,199,254,740,991). Use `SharedStatic<long>` or `SharedStatic<ulong>` when all 64 bits of a numeric identifier matter. Reading a nonzero integer as a managed pointer raises an exception.

The storage shares the 16 MiB allocation budget with unsafe buffers. `Data` is a reference. `UnsafeDataPointer` is an address in the bridge’s memory model. A valid alignment must be a power of two up to 65,536 bytes or zero for the default. No host address is exposed.

Burst compilation and dynamic library loading are unavailable in a Lens. `BurstCompiler.IsEnabled`, `IsLoadAdditionalLibrarySupported()` and `BurstRuntime.LoadAdditionalLibrary(...)` return false. Use the managed execution path or a [packaged native plugin](NativePlugins.md). Check each job independently, especially if the original relies on worker scheduling, a compiled function pointer or a specific binary layout.

## Query a collection

The compiler can include the sequential LINQ implementation from Unity’s .NET player profile. Keep predicates, selectors and comparers in the player build. When checking a deferred query, change the source after constructing the query and enumerate it twice. Also test empty input, duplicate keys, cancellation of a surrounding task and disposal after an early exit.

The [query comparison](../Validation/simulator/linq.json) checks method entries for the installed `System.Linq.Enumerable` overloads alongside 422 recorded values. This covers sequential queries. Check custom providers and expression trees separately.

## Share a buffer

Use a rectangular array for a grid with a fixed rank. The standalone runtime stores elements in row-major order and checks every dimension. For a board declared as `int[rows, columns]`, read `GetLength(0)` for the height and `GetLength(1)` for the width. A write at `[0, columns]` is invalid even if the next row has space.

- Rank 2 through 8 uses zero-based dimensions. `Clone` keeps the shape, and `Array.Copy` handles overlapping regions. Source and destination need matching ranks. Use a one-dimensional array for a flat input buffer.
- A `Span<T>` slice of an array shares its storage. Filling the slice changes the original array. `ToArray()` produces an independent copy. Check `TryCopyTo` before continuing with a possibly shorter destination.
- Use `ReadOnlySpan<T>` for read-only consumers. String slices use a managed UTF-16 buffer. Keep spans local to a method. Bounded `stackalloc`, fixed buffers, pinning and selected `MemoryMarshal` operations can share byte storage. Keep the owning allocation live and never retain a stack address. The bridge can allocate when Unity uses a view.
- Unity’s Inspector has its own serialization rules. A runtime-created rectangular array does not give a field a custom Inspector or save it in a Unity scene.

The [grid test](../Validation/simulator/matrixboard.json) compares 39 values including mutable vector cells, reads, writes, clones and overlapping copies. The [span test](../Validation/simulator/sketch.json) compares 22 values and renders line geometry from a sliced buffer. Browse the [System bindings](https://polyspecs.dev/bindings/system/) or [draw a debug guide](Performance.md#inspect-a-collider-or-ray).

## Choose an owner

For a variable number of results per index, [write a NativeStream](Jobs.md#collect-a-variable-number-of-hits). For resizable text, bit arrays and packed network data, [check buffer ownership](Jobs.md#keep-storage-valid) before retaining a view.

| Type | Owns storage | Use it for |
| --- | --- | --- |
| [NativeArray](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativearray-1) | Yes when allocated by its constructor | A fixed number of elements. Use `Copy` to populate a range. |
| [NativeList](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativelist-1) | Yes | A variable number of elements. Reserve capacity if you know the size in advance. |
| [NativeSlice](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativeslice-1) | No | A bounded view of a range or a field within a repeated record. Index zero is its first element. |
| [NativeReference](https://polyspecs.dev/bindings/unity-collections/#type-unity-collections-nativereference-1) | Yes | One shared value, such as a reduction result from a job. |

Assigning a container to a second variable copies the handle. Writes affect the same allocation. `AsArray`, `AsReadOnly` and `GetSubArray` also share data. After resizing a list, take a fresh view. To keep an independent copy, allocate another array and use `CopyFrom`.

Allocate containers in `Awake`, `Start` or a method that owns the work. A running Lens cannot access a pointer captured in the Editor. If you see [PS202](https://polyspecs.dev/diagnostics/#PS202), move authored values to a serialized array and initialize the container when the scene runs.

Use `Allocator.Temp` for a single call or frame. The portable runtime expires these allocations after the frame. Dispose `TempJob` storage promptly and dispose persistent containers in their owner’s teardown. A copied handle may still report `IsCreated` after a different copy releases the storage. Track the owner and dispose it once.

The Lens uses bounds-checked storage and copies value-type elements on read. Array lengths are limited to one million. A device can run out of memory much earlier. The runtime checks byte ranges when reinterpreting storage. Verify sizes and alignment when moving data to a [native function](NativePlugins.md). Use the standard allocator choices. Pointers to arbitrary process memory and custom allocators are unavailable.

### Read a field from every record

With a sequential structure that contains an `int key` followed by a `float weight`, `new NativeSlice<Entry>(entries).SliceWithStride<float>(4)` accesses only the weights. The byte offset is four and the stride is eight. Write one value, then check the owning record and its neighbors. A slice borrows the allocation. Dispose the owner once.

`entries.Reinterpret<byte>(8)` exposes all eight bytes of each record, including the key. The size parameter describes the original element. A changed structure can invalidate that size. See the [C# view tests](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ViewsTrial.cs) and [Simulator measurements](../Validation/simulator/memoryviews.json) for equal-width reinterpretation, byte access and strided fields. For asynchronous transfers, [wait for the destination](GPU.md#keep-a-readback-valid) before reading any alias.

## Use the correct math type

- Select lanes in one expression, such as `position.xz = position.zx`. A write requires distinct destination lanes. Browse the [vector and matrix reference](https://polyspecs.dev/bindings/unity-mathematics/).
- Use [`math.mul`](https://polyspecs.dev/bindings/unity-mathematics/#type-unity-mathematics-math--mul) for linear products. The `*` operator between two mathematics matrices multiplies components. A matrix subscript selects a column.
- [`quaternion.Euler`](https://polyspecs.dev/bindings/unity-mathematics/#type-unity-mathematics-quaternion--Euler) accepts radians. Convert degrees with `math.radians`. UnityEngine’s `Quaternion.Euler` takes degrees.
- Use `math.normalizesafe` when a direction can vanish. Check inputs to inverses and projections. Singular matrices, overflow, non-finite values and bit-identical floating-point behavior need separate testing.

[Compare individual calls with Unity](Numerics.md#read-a-result), including all 9,311 public method declarations in the Mathematics player module. View results for a [procedural mesh](#check-a-procedural-mesh) or check [the vector and matrix reference](https://polyspecs.dev/bindings/unity-mathematics/) before building a larger job.

## Schedule bounded work

[Run the four Jobs101 scenes](Jobs.md) to compare direct updates, a single job, a parallel job and a sorted search. The comparison uses 20 seekers and 36 targets. Test the size of your own workload before shipping.

Standalone exports run supported `IJob`, `IJobFor` and `IJobParallelFor` calls synchronously in issue order. Jobs finish before `Schedule` returns. [Job handles](https://polyspecs.dev/bindings/unity-jobs/#type-unity-jobs-jobhandle) represent completed work. Put outputs in shared containers. Avoid code that requires overlapping execution or depends on which worker finishes first.

The exporter can compile arithmetic inside [IJobParallelFor](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Unity.Jobs.IJobParallelFor.html) and other supported jobs into operations on individual numbers. Keep your Unity code and container checks. Methods outside this optimization use the regular translator. The [arithmetic test](../Validation/simulator/arithmetic.json) checks six optimized methods alongside jobs with shared data, repeated writes, slices and matrix transforms. Compare the values before measuring speed.

Use `IJobParallelForBatch` to process contiguous ranges. A final range may be shorter than the batch size. `IJobFilter` appends passing indices or filters an existing `NativeList<int>` in place. For `IJobParallelForDefer`, create a view with `AsDeferredJobArray()` and pass the list to `Schedule` with the producer’s handle. Read the view inside `Execute`. A pointer to a live, readable integer in Lens storage can also provide the length. Keep both the count and the underlying data valid until the job completes.

For a custom producer, keep its registration and concrete job type reachable. The [storage comparison](Jobs.md#interpret-the-comparison) runs Unity’s shared-key index producer from Boids. Check the generated work ranges and avoid retaining pointers to job data or a work-stealing cursor after the callback returns.

The [collection job test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Jobs/Runtime/ProducersTrial.cs) covers these operations and generated startup registration. A job can be registered during export even if the game never schedules it. Only scheduled or directly invoked job bodies need executable code in the Lens.

For [particle jobs](https://polyspecs.dev/bindings/unityengine-particlesystemjobs/), schedule work from [`OnParticleUpdateJobScheduled`](https://polyspecs.dev/bindings/#message-OnParticleUpdateJobScheduled) on the emitter. Read or change supported channels only within `Execute`. The temporary channel views expire when the job returns. The [job comparison](../Validation/simulator/jobs.json) includes a sequence of observation, movement and color updates, custom streams and a final partial batch.

The Lens does not run Burst binaries, the native Unity worker scheduler, ECS systems or general multithreaded code. Work still counts toward the script budget. Profile a representative scene on the glasses before choosing batch and particle counts. Use [Play to Lens](Player.md) for projects that require the full Unity job system.

## Move a group of transforms

Use `IJobParallelForTransform` for a group of objects that share one update. Create two cubes and attach this script to their parent. Assign the cubes to **Items**. Press Play and check both cubes move along their local X axis. Export the scene and compare the final position.

```csharp
using UnityEngine;
using UnityEngine.Jobs;

public sealed class GroupShift : MonoBehaviour
{
    public Transform[] items;

    struct Shift : IJobParallelForTransform
    {
        public void Execute(int index, TransformAccess item)
        {
            item.localPosition += Vector3.right * 0.05f;
        }
    }

    void Start()
    {
        var group = new TransformAccessArray(items);
        try
        {
            new Shift().Schedule(group).Complete();
        }
        finally
        {
            group.Dispose();
        }
    }
}
```

- A write job skips missing transforms and retains the original indices. A [read-only schedule](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Jobs.IJobParallelForTransformExtensions.ScheduleReadOnly.html) visits missing entries. Check `item.isValid` before reading one.
- Copies share the same transform list. Avoid resizing it from a job. Use the access object only during `Execute`, then dispose the array once in its owner.
- The Lens serializes these operations. Depend on the job handle and input index, and avoid relying on worker order.

The [Simulator comparison](../Validation/simulator/transform-jobs.json) checks 245 Unity values. It covers parented transforms, local and world poses, nonuniform scale, both transform matrices, invalid entries, dependencies and by-reference scheduling. Browse the [UnityEngine.Jobs bindings](https://polyspecs.dev/bindings/unityengine-jobs/).
