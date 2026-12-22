# Vectors and math

Use `UnityEngine` values to place scene objects and `Unity.Mathematics` for vector operations, matrices, noise and random sequences. [Look up an overload](https://polyspecs.dev/engine/?q=math.normalize) to compare its outputs in Unity 6.7 and the Lens Studio Simulator.

## Face a target on the table

Pass a target and an object position in the same coordinate space. This helper keeps the object upright. When the target is directly overhead or too close for a steady heading, the current orientation stays in place.

```csharp
using Unity.Mathematics;
using UnityEngine;

public static class AimHeading
{
    public static Quaternion Face(Vector3 origin, Vector3 target, Quaternion current)
    {
        float3 delta = target - origin;
        delta.y = 0f;
        if (math.lengthsq(delta) < 0.000001f)
            return current;

        quaternion facing = quaternion.LookRotationSafe(delta, math.up());
        return facing;
    }
}
```

Call `transform.rotation = AimHeading.Face(transform.position, point, transform.rotation);` after you resolve the hit point in Unity world space. For a hand ray, start with the [hand input guide](Hands.md).

- Check [LookRotationSafe](https://polyspecs.dev/engine/?q=quaternion.LookRotationSafe) for the vector inputs used by the test.
- Use [math.mul](https://polyspecs.dev/engine/?q=math.mul) for a linear transform. For `Unity.Mathematics` matrices, `a * b` multiplies matching entries.
- Pass radians to [quaternion.Euler](https://polyspecs.dev/engine/?q=Unity.Mathematics.quaternion.Euler) and degrees to [Quaternion.Euler](https://polyspecs.dev/engine/?q=UnityEngine.Quaternion.Euler).
- Choose [jobs and collections](Compute.md) when you need to update groups of entities. A math method can run as translated C# or as a bridge operation. Its presence in a replay tells you nothing about Burst scheduling or parallel execution.

## Read a result

1. Search for [Vector3.Slerp](https://polyspecs.dev/engine/?q=Vector3.Slerp). Find the overload with two vectors and a float.
2. Expand **Compare 10 inputs**. Each button selects one of the recorded calls. A circle marks exact agreement. A diamond marks results that differ within the test tolerance. The first difference opens automatically when one exists.
3. Compare the columns in order. For a vector these are x, y and z. For a method with a return value and `out` arguments, the return value comes first. Calls that modify a struct can include the new state after the call.
4. Open **Test source** for the generated C# program. Find the displayed call. The `Read` or `Put` method shows which fields the test sampled. For example, a string produces its length followed by UTF-16 code units. A 64-bit integer produces two 32-bit words, low word first.

The displayed inputs are numbered from one. To reproduce a call from the source, subtract one and pass that number as the second argument to `Run`. The number in the enclosing `Set` method name is the first argument. Use the Transform supplied by the [spatial value test](../Validation/Runtime/CompassTrial.cs) for cases that read the scene.

## Follow the flock

Use [Sebastian Lague’s Boids](https://github.com/SebLague/Boids/tree/fdda4db1368df92fbacd8a644bbe6dc61d705441) to see a small difference affect a whole simulation. Each agent aligns with nearby agents, steers toward their center and turns away from obstacles. Even with the same starting seed, a small steering change can move an agent across a distance threshold.

Select an agent, change the view or drag the frame slider. The outline marks Unity and the filled arrow marks the Simulator. The faint lines show each complete trip. The brighter paths show the route so far. **Neighbors** gives Unity’s count first and the Simulator’s count second. The green connections show which agents were within the Simulator's sensing distance on the preceding step.

The [flight recording](../Validation/simulator/flock.json) compares 48 agents over 240 updates at a fixed 1/60 second simulation step. 9,151 of 11,520 poses agreed within 1 cm and 1°. The two runs had the same neighbor count in 10,085 samples. Each run passed 11,472 steering checks against its own inputs. The Simulator averaged 29.94 fps with a 95th percentile frame time of 41.28 ms.

Choose **First split** to see agent 12 turn at frame 122. Step back one frame. The positions differ by just 0.31 mm, with seven neighbors in each run. Project the two headings 5 m forward with the game’s 27 cm sphere. At the nearest edge of the ring, [the Unity path overlaps by about 0.006 mm and the Simulator path clears by 0.33 mm](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/flock.test.mjs). A different avoidance turn changes which agents become neighbors. By the last frame, 23 of 48 poses agree within tolerance. For networked play, synchronize authoritative positions when this drift matters.

### Run the obstacle scene

1. Get the linked revision and open a copy of the obstacle scene with the [bridge installed](Install.md). Choose **PhysX** for the sphere casts.
2. Start with 48 agents. Each agent considers every other agent. Doubling the size of the flock roughly quadruples the number of pair checks.
3. Check the thread count in `BoidCompute.compute`. A group has 1,024 threads. Guard the kernel before indexing `boids` so surplus threads exit without reading or writing beyond the allocated records.
4. Build a standalone Lens and watch the group pass the obstacles. Check both the [size report](Build.md) and [frame intervals](Performance.md) before increasing the agent count.

```hlsl
if (id.x >= (uint)numBoids) return;
```

The comparison uses the same bounds check on both sides. It keeps all five original C# scripts, sets the starting seed in a separate component and adjusts the agent count in the test scene. The desktop player runs the compute shader on Metal. The Lens runs the exported kernel. The comparison independently recalculates the expected neighbor count, heading, center and separation from each run’s preceding positions and directions. The time per rendered frame is separate from the fixed simulation step.

## Check the scope

| Run | Methods | Calls | Values matched exactly |
| --- | ---: | ---: | ---: |
| [Unity.Mathematics](../Validation/simulator/lattice.json) | 9,311 | 83,799 | 514,930 / 514,932 |
| [UnityEngine values](../Validation/simulator/compass.json) | 1,060 | 10,600 | 54,886 / 55,967 |

The first run uses nine input sets for the 74 public types with methods in the Unity 6.7 Mathematics player module. Vector swizzles account for many of these declarations. The second uses ten sets for 24 value and utility types in the Core module, including colors, bounds, rays, matrices and rotations. Some methods take no arguments. Individual arguments can repeat across the sets.

The comparison preserves negative zero and handles matching NaNs as equal. It checks integers, flags, character codes and hashes exactly. For per-process hashes, the program compares the result to an independent calculation in that same process and records the boolean. For values with a tolerance, divide the absolute difference by the larger of 1 and the magnitude of the Unity result. The limit is 0.00001 for single precision and 0.000000000001 for double precision. Signed zeros can differ within tolerance.

The reference comes from the **Unity 6.7 macOS player**. Even small changes in where a player rounds a dot product can flip a quaternion equality test. For rotations, the comparison also checks [3,648 nearly parallel vector and rotation pairs](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/angles67.test.mjs). If a JavaScript host discards NaN sign bits, the bridge uses the .NET quiet NaN pattern when a math operation reads the bits. Preserve custom NaN payloads as integers when exact bit patterns matter.

These checks cover the displayed calls and values. Test your own edge cases for near-singular matrices, non-finite inputs, pointer bounds and lockstep simulation. Use [API usage](Usage.md) to find which methods actually ran in your game.
