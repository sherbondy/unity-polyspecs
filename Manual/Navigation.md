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

### Queue more than one agent

Route requests share the search budget in `NavMesh.pathfindingIterationsPerFrame`. Set destinations when they change and let pending work run. Resubmitting every frame can keep a long path from settling. For a door or crossing, check the agent’s `areaMask`, `isPathStale` and `autoRepath` after the link or area cost changes. Keep an arrival test separate from the successful return of `SetDestination`.

[Portage](../Validation/simulator/portage.json) queues two agents and changes a ferry link, costs and filters while they travel. [Excursion](../Validation/simulator/excursion.json) compares stopping, manual velocity, warping and handing position updates to a script. Check [crowd movement](#compare-the-nine-samples) separately. Two agents can find the same route as Unity and still steer around one another differently.

### Hand a jump back to navigation

For a scripted jump, set `autoTraverseOffMeshLink` to `false`. When `isOnOffMeshLink` becomes true, read `currentOffMeshLinkData` once. Animate toward its `endPos` plus the agent's base offset along the surface normal. A wide crossing can put two agents on different parts of the same landing.

Call [CompleteOffMeshLink](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMeshAgent.CompleteOffMeshLink.html) once after the last animation write. You can read the new [nextPosition](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMeshAgent-nextPosition.html) immediately. With `updatePosition` enabled, the Transform follows on the next navigation step. Leave it disabled if your animation system owns the Transform.

To diagnose a pop, pause on the last airborne frame and compare `transform.position` and `nextPosition` again on the next update. Check the landing floor, base offset and any root motion that still writes to the character.

## Inspect a route in Unity 6.7

For a tower defense game, check that enemies can still reach the exit before accepting a new tower. Use a [NavWorld](https://docs.unity.com/en-us/engine/6000.7/script-reference/unity/ai/navigation/lowlevel/navworld) query when you need the traversed polygons or want control of the search budget. Use the same agent type and area mask for both ends.

```csharp
using Unity.AI.Navigation.LowLevel;
using Unity.Collections;
using UnityEngine;
using UnityEngine.AI;

public static class LevelRoutes
{
    // Returns false for an incomplete search or a partial path.
    public static bool ReachesExit(NavMeshAgent actor, Vector3 exit)
    {
        using var world = NavWorld.GetDefaultWorld();
        var bounds = new Vector3(.3f, 1, .3f);
        var start = world.MapLocation(actor.transform.position, bounds,
            actor.agentTypeID, actor.areaMask);
        var end = world.MapLocation(exit, bounds, actor.agentTypeID, actor.areaMask);
        if (!world.IsValid(start) || !world.IsValid(end)) return false;

        using var search = new NavQueryBuffer(world, Allocator.TempJob, 1024);
        var status = world.BeginFindPath(search, start, end, actor.areaMask);
        for (int i = 0; i < 16 && (status & NavQueryStatus.InProgress) != 0; i++)
            status = world.ContinueFindPath(search, 64, out _);

        if ((status & NavQueryStatus.Success) == 0) return false;
        var result = world.EndFindPath(search, out int nodes);
        return (result & NavQueryStatus.Success) != 0
            && (result & NavQueryStatus.PartialResult) == 0 && nodes > 0;
    }
}
```

A location belongs to its current navigation world. Map both ends again after replacing a surface. To diagnose a failure, log the locations, status flags and node count independently. A valid destination can still be on a disconnected island. Equal routes can visit different numbers of nodes.

### Follow steps and slopes

For a fixed staircase, compare the player's feet at the bottom, halfway up and on the landing. Enable **Build Height Mesh** on the surface in Unity, rebake and export again. Check each part of the result separately.

- `NavMesh.CalculateTriangulation` draws the coarse polygons that connect areas of the level.
- `NavWorld.MapLocation` projects a point onto a navigation node. Keep the vertical search extent small enough to avoid another floor.
- `NavMesh.SamplePosition` can resolve a different ground height when a height mesh is present. Subtract `baseOffset` before comparing an upright agent with the ground.

## Compare the nine samples

In Package Manager, select **AI Navigation → Samples → Build And Connect NavMesh Surfaces**. Open a sample and bake any missing surfaces. For a useful comparison, record the agent’s requested destination, its path state and its world position in both players. Prefer a fixed world target over two mouse clicks on different screens.

Each link opens a [recorded comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Routes/Runtime/RoutesTrial.cs) over 240 updates. **Search result** compares the low-level query outcome. **Agent state** includes whether the agent is on a mesh, has a path, has a pending request or is traversing a link. **Worst gap** includes observations after the agents chose different goals.

| Unity example | Search result | Agent state | Within 1 cm | Worst gap | Simulator fps | Frame p95 | Over 33.33 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Multiple agent sizes](../Validation/simulator/gatewidth.json) | 62 / 62 | 62 / 62 | 45 / 62 | 50.8 mm | 55.5 | 18.25 ms | 2 / 240 |
| [Dropping a plank](../Validation/simulator/deckdrop.json) | 31 / 31 | 31 / 31 | 28 / 31 | 142.8 mm | 56.0 | 18.03 ms | 1 / 240 |
| [Surface rotation](../Validation/simulator/bankturn.json) | 31 / 31 | 31 / 31 | 31 / 31 | <1 mm | 57.5 | 19.02 ms | 2 / 240 |
| [Sliding window](../Validation/simulator/endlesspath.json) | 31 / 31 | 31 / 31 | 31 / 31 | 2.4 mm | 45.0 | 20.14 ms | 5 / 240 |
| [Terrain window](../Validation/simulator/islandpath.json) | 31 / 31 | 31 / 31 | 11 / 31 | 89.2 mm | 36.0 | 70.67 ms | 17 / 240 |
| [Changing a mesh](../Validation/simulator/sculptpath.json) | 186 / 186 | 183 / 186 | 70 / 186 | 8.88 m | 46.7 | 61.11 ms | 22 / 240 |
| [Dungeon](../Validation/simulator/tilemaze.json) | 31 / 31 | 31 / 31 | 31 / 31 | <1 mm | 56.9 | 19.33 ms | 2 / 240 |
| [Stair height](../Validation/simulator/stairpath.json) | 62 / 62 | 62 / 62 | 35 / 62 | 559.5 mm | 57.2 | 19.73 ms | 2 / 240 |
| [Cornering](../Validation/simulator/cornerpace.json) | 31 / 31 | 31 / 31 | 23 / 31 | 47.7 mm | 57.7 | 18.42 ms | 2 / 240 |

The search result matched at 496 of 496 points. Agent state matched at 493 of 496. Positions matched within 1 cm at 305 of 496. Before each agent’s first destination difference over 1 cm, 262 of 307 positions met that tolerance.

**Frame p95** is the frame time at the 95th percentile. A run can average over 30 fps and still stutter during a surface rebuild. Check the last column for frames that took longer than 1/30 of a second.

Check **Surface rotation** and **Sliding window** first for a moving surface. Watch the goal as well as the actor in **Changing a mesh**. An earlier arrival can change which agent gets the next random destination. In **Stair height** the states can match while the height differs. Test the exact turn radius, obstacles and slopes you use in the game before driving collisions from an agent.

## Change a route

| Change | Unity workflow | Standalone behavior |
| --- | --- | --- |
| Close a crossing | Toggle a `NavMeshLink` or call `NavMesh.SetLinkActive` | The next path search respects direction, width, costs and area masks. Let an occupied link finish before swapping it. |
| Animate a jump | Disable automatic traversal, read `currentOffMeshLinkData` and call `CompleteOffMeshLink` on landing | The link stays occupied until the [handoff](#hand-a-jump-back-to-navigation). Test both directions and cancellation. |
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
- [Unity’s triangulation](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AI.NavMesh.CalculateTriangulation.html) describes the coarse path surface. On Unity 6.7 the exporter also queries the surface for generated links and samples its height between corners. Nonplanar faces store millimeter offsets with a shared limit of 2,097,152 sampling points per export. The interpolated height can smooth a sharp step.
- The runtime builder accepts triangle meshes, [TerrainData](Terrain.md), boxes, spheres, capsules and box modifiers. Collect the sources again after changing a surface. Rebuild the walkable data to let agents use it. Compare [the Ridge test](../Validation/simulator/ridge.json) for edits with a live collider. Native limits include 65,536 input triangles, 2,048 volumes, 1,024 tiles and 4,194,304 padded grid cells. A separate work budget limits overlapping triangles. Coarsen voxels or reduce the volume if the baker refuses a request.
- Runtime builds use Recast for navigation detail. Terrain heights come from the data asset. A small local volume can use every sample. Large regions use a coarser grid to stay within the triangle budget. Keep the volume tight around moving agents and test narrow paths near holes.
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
