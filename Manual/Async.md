# Tasks and async code

Keep the async methods in your game and its dependencies. PolySpecs compiles the C# state machines from Unity player assemblies. A standalone Lens schedules continuations on its script thread. Use an await when work needs another frame or depends on input, a [request](Requests.md) or a [readback](GPU.md).

## Advance a round

Create `RoundGate.cs` and attach it to an active GameObject. This example checks two different continuations. A task first yields to its scheduler. Unity’s [Awaitable](https://docs.unity3d.com/6000.7/Documentation/Manual/async-await-support.html) then waits for a frame boundary. Both operations use the lifetime of the object.

```csharp
using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

public sealed class RoundGate : MonoBehaviour
{
    public int points;

    static async Task<int> Bonus(CancellationToken token)
    {
        await Task.Yield();
        token.ThrowIfCancellationRequested();
        return 25;
    }

    async void Start()
    {
        var lifetime = destroyCancellationToken;
        try
        {
            int bonus = await Bonus(lifetime);
            await Awaitable.NextFrameAsync(lifetime);
            lifetime.ThrowIfCancellationRequested();
            points += bonus;
            Debug.Log("Round complete " + points);
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested)
        {
            return;
        }
    }
}
```

1. Leave **Points** at zero. Enter Play Mode and check for **Round complete 25**.
2. Build a standalone SPK. In the Lens Studio Simulator check that the result appears once.
3. Repeat with a script that destroys the object in its first `Update`. Check that the round never grants a bonus. Disabling a component and destroying it have different lifetimes. Use a token you cancel in `OnDisable` if disabling should stop the operation.

## Wait for a game condition

Choose a coroutine when a sequence belongs to one object. For example, wait for a service door to open before awarding points. The engine resumes the code on its script thread. Keep work between yields small.

```csharp
using System.Collections;
using UnityEngine;

public sealed class DoorBonus : MonoBehaviour
{
    public bool doorOpen;
    public int points;
    Coroutine pending;

    void OnEnable()
    {
        pending = StartCoroutine(nameof(Award), 5);
    }

    IEnumerator Award(int amount)
    {
        yield return new WaitUntil(() => doorOpen);
        points += amount;
        pending = null;
    }

    void OnDisable()
    {
        if (pending != null) StopCoroutine(pending);
        pending = null;
    }
}
```

A direct `StartCoroutine(Award(5))` takes the same route through the scheduler. The string overload looks up a compiled method on the receiving component. Use `nameof` for a fixed target. Names read from Inspector fields can keep additional coroutine methods in the build. When you stop a routine, keep the original iterator or the returned `Coroutine` handle. Constructing another iterator creates a different instance.

For overlapping runs, stop one with its handle. In the Unity 6.7 comparison, `StopCoroutine(nameof(Award))` cancelled every copy started by name on that component. A copy started with `StartCoroutine(Award(5))` kept running. Check the handle before stopping a routine that may have finished immediately.

- Use `WaitForSeconds` for game time or `WaitForSecondsRealtime` for an unscaled delay. A paused game can still complete a real-time delay.
- Use `WaitUntil` and `WaitWhile` with a predicate. Unity 6.7 also accepts a time limit, a timeout callback and a clock. Supply `WaitTimeoutMode.InGameTime` for scaled time.
- A custom `IEnumerator` can return another iterator from its `Current` property. A `CustomYieldInstruction` can instead implement `keepWaiting`. Avoid a loop that never returns control.
- Yield [Addressables scene loads](LocalAssets.md#load-a-local-scene) and activation separately when gameplay decides when to reveal the level.

The [Lifeline test](../Validation/simulator/lifeline.json) records method arguments, nested waits, a resettable struct, overlapping jobs, three cancellation paths and two timeout callbacks. It compares outcomes across Unity and Lens Studio. Exact wake-up frames depend on the frame rate. See [Unity's coroutine reference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.StartCoroutine.html).

### Check the order of callbacks

If a hit registers one frame late, log the frame number when starting the coroutine, when its condition becomes true and immediately after each yield. Compare those events with the update that moves the target. An iterator that finishes immediately and one that yields `null` can produce different orders. Keep the original handle when stopping a child coroutine.

[Cadence](../Validation/Players/Cadence/Runtime/CadenceTrial.cs) records nested iterators, immediate completion, stops, fixed updates and end-of-frame waits. Compare the [187 events](../Validation/simulator/cadence.json) against your sequence. The trace checks order and frame boundaries. It makes no guarantee about elapsed wall time under load.

## Choose a continuation

| Need | Approach | Check in the Lens |
| --- | --- | --- |
| Return a result to several callers | `Task<T>`, `TaskCompletionSource<T>`, `WhenAll` or `WhenAny` | Test successes, faults and cancellation. A completed input can continue synchronously. |
| Avoid an allocation for a frequent immediate result | `ValueTask<T>` or a managed `IValueTaskSource<T>` | Consume once. Use `AsTask` if the result needs sharing. |
| Resume at a Unity boundary | `Awaitable.NextFrameAsync`, `FixedUpdateAsync` or `EndOfFrameAsync` | Await each instance once. Check the order relative to `Update` and `LateUpdate`. |
| Pause for a timer | `Task.Delay`, `CancelAfter` or `System.Threading.Timer` | Callbacks need the player loop. A slow frame delays delivery. |
| Consume a sequence | `await foreach`, `await using` and `IAsyncDisposable` | Stop early and confirm that cancellation and `finally` release the source. |
| Bridge an event | `TaskCompletionSource<T>` or `AwaitableCompletionSource<T>` | End every pending operation when the owner goes away. A callback can run before the setter returns. |
| Use a package scheduler | Install the library as usual and keep its player-loop registration | Check the [package measurements](Packages.md#what-ran-in-the-simulator) for async streams, cancellation and UI events. |

## Budget the script thread

A standalone Lens runs `Task.Run`, thread-pool callbacks and `Awaitable.BackgroundThreadAsync` cooperatively. `ConfigureAwait(false)` does not create a worker. Divide long CPU work into bounded chunks and return to the loop between chunks. [Jobs](Compute.md#schedule-bounded-work) also complete on the calling thread.

Use async waits when the next completion requires a later frame. Unsatisfied blocking waits can throw. For example, a completed task can return its result immediately, while `.Result` on an incomplete task can prevent its own continuation. Use `SemaphoreSlim.WaitAsync` for a queue or `WaitOne(0)` for a poll. Wait handles have local state. Named kernel objects, OS threads, thread affinity and real parallel execution are outside this model. Investigate [PS338](https://polyspecs.dev/diagnostics/#PS338) in a build report.

## Verify a package

The [round replay](../Validation/simulator/guideexamples.json) destroys one gate during its first update and checks that only the surviving gate scores. The [task test](../Validation/simulator/tasks.json) exercises [compiler-generated state machines](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/TaskTrial.cs), including custom awaiters, generic results, cancellation, exceptions, cleanup and Unity asset completion. The [exception test](../Validation/simulator/exception.json) records the order of filtered catches, nested callbacks, rethrows and cleanup, including a cancelled await. The [work queue test](../Validation/simulator/cooperation.json) covers timers, context flow, local waits and async gates. In the nested rethrow case, the Lens follows the [C# filter rules](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/language-specification/statements#1311-the-try-statement). An exception escaping a filter rejects that handler and preserves the original exception. Unity 6000.2.6f2 Play Mode on this Mac propagated the predicate’s exception in that case. Keep predicates simple when matching both environments.

The [GPU pipeline](../Validation/unity67-library/simulator/pkg-pipeline.json) carries a result from a job through GPU readback and library continuations.

Use [runtime API logging](Usage.md#record-calls-in-a-running-lens) to check whether the continuation actually ran. Record its effect too. For example, confirm a cancelled save leaves the previous value intact after restarting the scene.
