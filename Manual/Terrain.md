# Terrain and collision

Edit a Unity heightmap from C#, keep a collider on the same surface and check the result with a ray. The Breakwater sample uses three height readings to decide when a cargo boat can leave port.

## Play Breakwater

Aim at **1**. Gold circles mark the two banks that will move. Press and release, then wait for all three readings to fall below the waterline. Send the boat across with **Sail**. Use **Hint** to find the next move.

The readings show the ground height relative to the water in Unity units. A bank must lie at least **0.018** below the surface to clear the keel. A press moves a bank and its immediate neighbors. To deliver all three loads in six moves, use **1**, then **1 and 3**, then **1, 2 and 3**. Sail between loads. Two hands can press different keys together.

Switch to **Poke** to move an index tip into the key. **Ray** pinches at a distance. Watch the amber bar under the last key each hand selected. It stays put after release until the interaction group changes focus. See [XRI focus](Controls.md#keep-focus-after-release).

**Run two-hand test** sends the same input sequence as the [installed sample test](../Validation/simulator/kit-breakwater.json). It loses tracking during a pinch, resets a moving boat, checks the collider under all three buoys and completes the route. The browser runs the exported C# methods and triangle queries locally. Its canvas uses simpler lighting, texture filtering and labels. It does not request a camera or connect to a headset.

## Open the harbor in Unity

1. Extract [PolySpecs Arcade](Arcade.md) and open **Assets / PolySpecs Arcade / Breakwater / Breakwater.unity**. In an existing project with the [three packages](Install.md), choose **Tools / PolySpecs / Samples / Breakwater**.
2. Select **Breakwater / Estuary**. The Terrain and Terrain Collider should reference the same TerrainData. The tile is 1.92 units wide and 1.08 deep. It has 33 height samples on each axis.
3. Enter Play Mode. Point at **Hint** and release a pinch. The first two banks light up. Hover over **2** to see which three banks it controls.
4. Press **1**. Select Estuary in the Scene view and look across the channel. The two raised banks should flatten before the mint light appears. Press **Sail** and then **Reset** before the boat arrives.

![Unity Play Mode after Hint. Gold rings identify the first two banks. The amber underline marks the key that has focus.](../docs/public/images/breakwater-hint.png)

Stop Play Mode, select **Tools / PolySpecs / Build and Preview** and analyze the scene. Build the SPK and open the generated **Project/PolySpecs.esproj** in Lens Studio. In the SPECS preview, repeat the first crossing. The piers and lighthouse should stay fixed while the central banks change. Check the [build report](../Validation/simulator/breakwater.json) for the signed size of this version.

![Breakwater in Lens Studio Simulator. Two red buoys block the channel. The rightmost bank is under water.](../docs/public/images/breakwater-lens.jpg)

## Share a heightmap safely

A Terrain and a TerrainCollider can refer to different assets. If a tool raises the ground and the player still walks through it, check both references. Clone the data once per session when an edit should disappear at the end of play. The sample restores both references and destroys the copy on exit.

```csharp
using UnityEngine;

public sealed class Channel : MonoBehaviour
{
    public Terrain shore;
    public TerrainCollider bottom;
    TerrainData original, previous, live;

    void Awake()
    {
        original = shore.terrainData;
        previous = bottom.terrainData;
        live = Instantiate(original);
        shore.terrainData = live;
        bottom.terrainData = live;
    }

    public void Dig()
    {
        float[,] patch = live.GetHeights(7, 12, 19, 9);
        for (int z = 0; z < 9; z++)
            for (int x = 0; x < 19; x++)
                patch[z, x] = Mathf.Max(0f, patch[z, x] - 0.1f);
        live.SetHeights(7, 12, patch);
    }

    void OnDestroy()
    {
        if (shore) shore.terrainData = original;
        if (bottom) bottom.terrainData = previous;
        if (live) Destroy(live);
    }
}
```

The [guide check](../Validation/simulator/channel.json) cuts two strokes, tests both ends of the rectangle and casts through the middle. Removing the component should restore the original height and collision.

Use this component on its own tile with at least 33 samples per side. Wire a button to `Dig`. [SetHeights](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/TerrainData.SetHeights.html) takes a column and row for its starting point. The array reverses that order. `patch[z, x]` is a normalized height, so a change of 0.1 on Breakwater’s 0.32-unit tile cuts 0.032 units from the surface. Reuse the array during repeated strokes. [Breakwater.Sculpt](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/Breakwater.cs) fills a single 9 × 19 buffer and writes it once per brush update.

## Measure clearance

[SampleHeight](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Terrain.SampleHeight.html) accepts a world position. Add the tile’s base Y once to get the surface elevation. An elevated or submerged tile makes mistakes easy to spot.

```csharp
float groundY = shore.GetPosition().y + shore.SampleHeight(probe);
float clearance = waterY - groundY;
bool canPass = clearance >= 0.018f;
```

| Question | API | Coordinates |
| --- | --- | --- |
| How high is a grid point? | `GetHeight` | Integer column and row. Returns tile-relative units. |
| Where is the surface between points? | `GetInterpolatedHeight` | X and Z normalized to 0 through 1. Uses the triangle through the cell. |
| Can a character stand here? | `GetSteepness` and `GetInterpolatedNormal` | Normalized tile coordinates. Steepness is in degrees. |
| Is there ground under the foot? | `IsHole` or a collider raycast | The hole grid has one fewer entry per axis than the height grid. |
| Which layer dominates? | `GetAlphamaps` | Read the result as `[z, x, layer]` at the exported weight resolution. |

A height can still be sampled under a hole. To cut an opening, write `false` into the corresponding cells with [SetHoles](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/TerrainData.SetHoles.html). Write `true` to restore solid ground. Cast from above and check both the hole and its neighbor.

![The boat reaches mid-channel in Unity Play Mode. The wake follows the stern and no red buoys remain.](../docs/public/images/breakwater-sail.png)

## Paint a path during play

To change ground color under a character, get a small rectangle with `TerrainData.GetAlphamaps`. Change the weights in `[row, column, layer]` order. Keep their sum at one for each point. Send the rectangle back with `SetAlphamaps`. Call `Terrain.Flush()` after a batch. Use separate TerrainData assets if only one instance should change.

For a brush that renders to a texture, save `RenderTexture.active` and restore it in a `finally` block. Use a single-channel target for elevation or holes. Keep the source rectangle and the destination offset inside their respective grids.

| Brush | Copy the active region | Before reading a delayed edit |
| --- | --- | --- |
| Elevation | `CopyActiveRenderTextureToHeightmap` | Call `SyncHeightmap()` before querying the new heights. |
| Ground color | `CopyActiveRenderTextureToTexture` with `TerrainData.AlphamapTextureName` | Call `SyncTexture` with the same name. Each control texture carries up to four weights. |
| Holes | Disable `enableHolesTextureCompression` before writing. Use `TerrainData.HolesTextureName`. | Call `SyncTexture` with the holes name before checking `IsHole`. |

When writing directly to the tile texture, mark the affected rectangle with `DirtyHeightmapRegion` or `DirtyTextureRegion`. A terrain change callback can arrive while a CPU read would still see the previous values. Check its synchronization flag.

## Place trees and details

Keep tree prototypes, detail prototypes and instance positions in TerrainData. Validate the trunk collider with a ray or a moving object. For a gameplay landmark that needs exact branches, a custom shader or an animated mesh, use a separate prefab.

PolySpecs exports up to 16,384 authored detail transforms per tile. Edits and other densities use deterministic placement, so individual blades can move. Inspect both the density and the silhouettes at the player's eye height.

## Connect terrain tiles

Give adjacent tiles equal footprints, matching edge heights and the same `groupingID`. Enable `allowAutoConnect` and call `TerrainUtility.AutoConnect()` after moving tiles. Use `TerrainMap.CreateFromPlacement` to check positions and `CreateFromConnectedNeighbors` to walk the live links. A tile from a different group can be physically adjacent without being connected.

For manual layouts, call `SetNeighbors` on both sides. A one-sided change leaves the opposite link in place. [Watershed](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Watershed/Runtime/WatershedTrial.cs) checks a four-tile layout with one isolated group.

## Check the surface at a distance

Move a game camera toward a slope and look across the seam between tiles. Set `heightmapPixelError` on the Terrain and check whether the active quality level overrides it. The renderer spends up to 64 patches per visible tile, prioritizing visible detail and hole boundaries. Each patch covers 16 × 16 cells at the chosen detail level. Connected tiles with matching resolutions share edge information.

Use `GetPatchMinMaxHeights` and `GetMaximumHeightError` to inspect the patch data. The [Contour example](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Contour/Runtime/ContourTrial.cs) edits a height and exercises both override arrays. Overrides influence the display. They leave the source heightmap and collider intact. Check a narrow ridge with a ray as well as a visual pass.

## Choose a tile size

| Input | What the standalone Lens uses |
| --- | --- |
| Height data | Use 33, 65, 129 or a larger power of two plus one, up to 4,097 samples per side. Queries and collision use all heights. Navigation samples at most 128 × 128 cells. Start with **129 × 129 or smaller** to fit the finest display grid in the patch budget. Check PS187 and the signed size before using a larger map. |
| Position and scale | Translate the tile. Keep identity rotation and unit scale. Set `TerrainData.size` in positive units. Place any additional Renderer on another object. See PS189. |
| Surface | The standalone build combines diffuse layers into a lit albedo at the texture budget, up to 1,024 pixels per edge. Weight queries use the authored grid. You can paint weights during play. Normal and mask maps and custom passes need adaptation. See PS190. |
| Details | Static trees, meshes and grass cards use exported prototypes. SpeedTree wind and billboard transitions need adaptation. See PS188. |
| Edits | Heights and holes update the shared surface. Synchronize delayed texture changes before reading them. Changing tile size or resolution rebuilds the grid. |
| Multiple tiles | Use group-based or manual links. Match the resolutions and write matching heights on both sides of a seam. Load tiles separately. |

The standalone runtime updates the affected height rows, nearby normals and collision bounds. An active native physics shape can require more work. Avoid changing the entire grid each frame. Rebuild a [navigation surface](Navigation.md) after a lasting edit if agents need to use the new path. The route in the last completed navigation build stays in use until you replace it.

## Rebuild a mesh collider

For a deformable mesh outside a Terrain, finish the vertex and triangle edits first. Assign [MeshCollider.sharedMesh](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MeshCollider-sharedMesh.html) to cook the changed surface. A collider added beside a MeshFilter can start with its mesh. Set the reference to `null` to remove the surface.

```csharp
Mesh edited = filter.mesh;
Vector3[] points = edited.vertices;
points[0].y += 0.02f;
edited.vertices = points;
edited.RecalculateBounds();
edited.RecalculateNormals();
surface.sharedMesh = edited;
```

Here `filter` is a MeshFilter with a readable mesh and at least one triangle. `surface` is a MeshCollider. Reuse a mesh across strokes. Keep a triangle proxy within 131,072 vertices and 131,072 triangles. For a convex proxy, use 4 to 4,096 points with nonzero volume and keep the hull within 255 vertices. A flat sheet needs thickness for a convex hull. Verify the [physics backend](Physics.md) if a dynamic body will land on the result.

## Check the final delivery

After the last crossing the counter reads **3 / 3**. The score counts completed flips, so a cancelled pinch should leave it unchanged. In a perfect run, all three lamps are filled and **Sail** becomes **Again**. Press it to restore the initial grid. Repeat with only the left hand.

![Breakwater in Unity Play Mode with all three shipments delivered. The boat is at the right pier and Again is available.](../docs/public/images/breakwater-win.png)

## Compare with Unity

| Check | Evidence |
| --- | --- |
| Tile elevations, surface layers, holes and neighbors | [Highland in Simulator](../Validation/simulator/highland.json) |
| Height edits followed by navigation and a falling body | [Ridge, 211 Unity values](../Validation/simulator/ridge.json) |
| Sixteen collision mesh updates, a convex clone and a landing | [Granite in Simulator](../Validation/simulator/granite.json) |
| Unmodified NavMeshComponents mesh tool and source tag | [Summit, 750 coordinates](../Validation/simulator/summit.json) |

These comparisons check scripted behavior. Check frame cost, hand placement and art on the glasses before release. See the standalone bindings for [TerrainData](https://polyspecs.dev/bindings/unityengine/#type-terraindata), [TerrainCollider](https://polyspecs.dev/bindings/unityengine/#type-terraincollider) and [MeshCollider](https://polyspecs.dev/bindings/unityengine/#type-meshcollider). Each member links to the matching Unity reference where one is available.
