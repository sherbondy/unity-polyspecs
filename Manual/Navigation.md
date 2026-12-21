# NavMesh and agents

Move an agent from a ray hit or a button press to a reachable point. For a fixed level, bake the floor in Unity. For doors, drawbridges and movable scenery, try links and carving before paying for a runtime rebuild.

## Play Glowbrook

Choose **1**, then **2**. Try **3** with the right bridge up. Its route is partial, so the frog stays on the middle island. Choose **Swap bridges**, then **3**. Return to **2**, swap back and go **Home**.

Choose **Show NavMesh** to see the triangles Unity baked. The gold boards cross gaps between three disconnected surfaces. A link provides the crossing. Hiding a bridge mesh alone would leave its link open.

Hover or focus a lily to calculate the route. Press **Pause**, then **Step** while the frog is walking to inspect the link transition. **Watch test run** feeds the same ray, poke and release sequence as the [installed package test](../Validation/simulator/kit-brook.json).

The browser runs the [exported C# methods](https://github.com/sherbondy/unity-polyspecs/tree/main/Examples/glowbrook) and navigation runtime in 1/60 s steps. It projects the exported triangles onto a canvas and sends button input through the Unity UI bindings. It pauses outside the viewport. Use the Lens to check stereo, optical contrast and tracking.

## Open the Unity scene

1. Open the [Arcade starter](Arcade.md) and choose **Assets / PolySpecs Arcade / Glowbrook / Glowbrook.unity**. In an existing project, [install the three packages](Install.md) and choose **Tools / PolySpecs / Samples / Glowbrook**.
2. Select **Glowbrook**. In the Inspector, **Floor** references `Islands.asset`. The [scene builder](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Editor/GlowbrookBuilder.cs) baked three boxes once, in the local coordinate system of **Pond**. It uses the built-in AI module.
3. Enter Play Mode. Select **Pond runner**. Check the agent as you move from lily 1 to 2. The preview line should cross the horizontal planks. Watch the path distance become finite after landing.
4. Exit Play Mode. Open **Tools / PolySpecs / Build and Preview**. Choose Standalone, analyze the scene and build it. Open `Project/PolySpecs.esproj` in Lens Studio. Use a ray to choose the first light and a fingertip to touch the second. Try **Reset** halfway across.

![Unity Play Mode after visiting the first lily. The line previews the first crossing before a fingertip press.](../docs/public/images/brook-hover.png)

The scene uses a tilted board in a [PolyVolume](https://polyspecs.dev/api/polyvolume/). The agent walks in Unity units. Scale the whole volume to fit the table. Scaling the visual floor transform alone does not resize a navigation bake. The sample sets ray reach to 48 Unity units for a camera 29 units from the board. Its [XRI canvas](UI.md) extends the hit area above each label with `Graphic.raycastPadding` so you can also touch the firefly.

## Use a baked surface

If your project already uses [AI Navigation 2.0](https://docs.unity3d.com/Packages/com.unity.ai.navigation@2.0/manual/NavMeshSurface.html), keep the package and bake its **NavMesh Surface** in Unity. The compiler can read the package components without installing AI Navigation in every project.

- Put the [NavMeshAgent](https://polyspecs.dev/bindings/unityengine-ai/#type-ai-navmeshagent) on the moving object. Match **Agent Type** and place its feet on the baked surface.
- Keep the surface enabled. To move the board, move the transform that registers its data. Keep points, links and geometry in the same frame.
- For data you register yourself, store the `NavMeshDataInstance` returned by `NavMesh.AddNavMeshData`. Call `Remove` on that handle when the level closes. Do this once per instance. Avoid registering a package-managed surface a second time.

### Send an agent to a target

Attach this component to an agent. Assign **Marker** to a transform on the floor. Connect a Unity button’s **On Click** to `WalkToMarker.Go`. To use a ray hit, move **Marker** to the hit point before calling `Go`.

```csharp
using UnityEngine;
using UnityEngine.AI;

[RequireComponent(typeof(NavMeshAgent))]
public sealed class WalkToMarker : MonoBehaviour
{
    public Transform marker;
    NavMeshAgent agent;
    NavMeshPath route;

    void Awake()
    {
        agent = GetComponent<NavMeshAgent>();
        route = new NavMeshPath();
    }

    public void Go()
    {
        if (!marker || !agent.isOnNavMesh) return;
        var filter = new NavMeshQueryFilter {
            agentTypeID = agent.agentTypeID,
            areaMask = agent.areaMask
        };
        if (!NavMesh.SamplePosition(marker.position, out var hit, 0.4f, filter)) return;
        if (!agent.CalculatePath(hit.position, route)) return;
        if (route.status == NavMeshPathStatus.PathComplete)
            agent.SetPath(route);
    }
}
```

[SamplePosition](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMesh.SamplePosition.html) looks for nearby walkable geometry. The radius in the example is in Unity world units. Use a small radius around a floor hit and check the expected floor in a multilevel game. A nearby point may be across a wall. [CalculatePath](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMesh.CalculatePath.html) can return a partial path. Inspect its status before committing to a move or showing an arrival effect.

For a continuously changing destination, [SetDestination](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMeshAgent.SetDestination.html) schedules the route. Give a new request time to resolve. Do not use `!hasPath` alone to detect arrival. On an automatic link we measured an infinite remaining distance followed by a landing frame with no active path. Check `pathPending`, `isOnOffMeshLink` and proximity to the destination. See [Glowbrook.Update](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/Glowbrook.cs).

## Change a route

| Change | Unity workflow | Standalone behavior |
| --- | --- | --- |
| Close a crossing | Toggle a `NavMeshLink` or call `NavMesh.SetLinkActive` | The next path search respects direction, width, costs and area masks. Let an occupied link finish before swapping it. |
| Animate a jump | Disable automatic traversal, read `currentOffMeshLinkData` and call `CompleteOffMeshLink` on landing | The agent reserves the link while your script moves its visual. Test both directions and cancellation. |
| Move a crate | Enable carving on a box or capsule `NavMeshObstacle` | The runtime clips the walkable triangles. With **Carve Only Stationary**, a moving crate steers nearby agents until it settles. |
| Move a character through a crowd | Set radius, avoidance priority and acceleration | Local steering approximates the movement of nearby agents. Check narrow passages and large crowds with your own agents. |
| Replace walkable geometry | Build or update a surface | The optional Recast module constructs new tiles on the Lens. Keep the region small and measure the frame that completes the build. |

The [navigation components](https://polyspecs.dev/bindings/unity-ai-navigation/) and [engine API](https://polyspecs.dev/bindings/unityengine-ai/) have separate reference sections. They include the Unity page for each documented type and member.

## Build at runtime

Try a bridge that can retract. Use [UpdateNavMeshDataAsync](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMeshBuilder.UpdateNavMeshDataAsync.html) to rebuild with the deck removed. Wait for completion, then query the new route. Check the return trip as well as the outward trip when a one-way link is available. The [Piers script](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/PiersTrial.cs) changes area costs and link availability before rebuilding with the deck restored. Compare [its route and filter measurements](../Validation/simulator/piers.json).

Start with a small surface and an explicit layer mask. Choose **Render Meshes** if the level has no collision geometry, or **Physics Colliders** to use simpler proxies. Collect only the relevant children or volume. An ignored branch, an area override or a modifier volume can change the answer even when the visual mesh is unchanged.

1. Enable native modules in the build. Call `NavMeshSurface.BuildNavMesh` or supply a list of sources, settings and local bounds to [BuildNavMeshData](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMeshBuilder.BuildNavMeshData.html). Register the result when using the low-level API.
2. Move or remove a piece. Recollect its sources before updating. The builder captures a snapshot of the submitted geometry.
3. Call `UpdateNavMeshData` for a synchronous rebuild or wait for `UpdateNavMeshDataAsync` to finish. The standalone asynchronous path queues a whole rebuild for a subsequent frame on the main thread. It does not run a worker pool. Use `Cancel` before the queued build starts if a newer request replaces it.
4. Query a path across the change. Test an unreachable endpoint as well as a valid path. Reopen the generated SPK with [the package inspector](Build.md) to check the final signed size.

The optional module uses [Recast v1.6.0](https://github.com/recastnavigation/recastnavigation/tree/v1.6.0). Baked-only projects omit the extra library. Runtime collection can retain a CPU copy of reachable mesh data. The [size check](Build.md) applies to the signed package including native code. Keep the accompanying `Licenses.txt` with distributed builds.

### Limits and diagnostics

- **PS176** identifies missing, ambiguous or oversized bakes. Prefer an assigned surface over unowned world navigation in additive scenes. Up to 131,072 active triangles are accepted. Use separate surfaces and links for disconnected or overlapping levels.
- **PS177** means a runtime build needs native modules. Enable them or bake in the Editor and remove the runtime build call.
- [Unity’s triangulation](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMesh.CalculateTriangulation.html) describes the coarse path surface. Fine height details, hidden automatic links and Unity’s internal search schedule are unavailable. Use explicit links. Different routes can have equal cost.
- The runtime builder accepts triangle meshes, [TerrainData](Terrain.md), boxes, spheres, capsules and box modifiers. Collect the sources again after changing a surface. Rebuild the walkable data to let agents use it. Compare [the Ridge test](../Validation/simulator/ridge.json) for edits with a live collider. Native limits include 65,536 input triangles, 2,048 volumes, 1,024 tiles and 4,194,304 padded grid cells. A separate work budget limits overlapping triangles. Coarsen voxels or reduce the volume if the baker refuses a request.
- Agent steering, avoidance quality, obstacle silhouettes and runtime voxelization are approximations. Use the Simulator for repeatable cases. Measure rebuild time, crowd cost and thermal behavior on glasses before shipping.

## Check the results

![Glowbrook in Lens Studio Preview with the first bridge down and the second bridge raised.](../docs/public/images/brook-preview.jpg)

| Check | Evidence |
| --- | --- |
| Static surface | [898 values](../Validation/simulator/nav.json) from queries, filters, link state, path corners, a second placement and removal |
| Walking | [25 Unity Play Mode runs](../Validation/navigation-motion.json) over 3,590 frames, plus the [six-metre Simulator walk](../Validation/simulator/walk.json) |
| Automatic crossings | [12 captured runs](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Fixtures/walk/links.json) over 2,273 frames. Entry, occupancy and landing flags match in this set. The widest position difference along the measured axis is below 1.7 mm. |
| Obstacles | [Two agents and a moving gate](../Validation/simulator/crossing.json). The second trip takes a detour, then the original direct path opens again. |
| Rebuilding | [133 values](../Validation/simulator/bake.json) across a limited volume, broken bridge and rebuild. [149 more](../Validation/simulator/sources.json) compare mesh and collider collection, transforms and modifiers. |
| Sample scripts | [Eight unchanged components](../Validation/simulator/islands.json) from two pinned repositories. A ray starts a route, a coroutine takes a custom link and Timeline sets an agent destination. |

To check the whole route, let the frog reach **Home**. After all three lights, the score stays at **3 / 3** and **Reset** changes to **Again**. Press it and confirm that the left bridge is down, the right bridge is up and all three fireflies have returned.

![Unity Play Mode after returning to Home with three lights in five moves.](../docs/public/images/brook-home.png)

These are focused comparisons. The tests do not establish identical paths for every level or performance on a physical device.
