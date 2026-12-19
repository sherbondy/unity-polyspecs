# Particle trails and ribbons

Leave a fading tail behind a moving projectile, or join several particles into a single streamer. Both effects use Unity’s [Trails module](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ParticleSystem.TrailModule.html) and a separate material on the Particle System Renderer.

## Inspect Ribbon Flight

Move from tick 15 to 17 to see a saved trail restored. At tick 22 the two ribbons join into one zigzag. At tick 26 one end attaches to the emitter. Switch to **Mesh** to inspect the triangles or **UV** to see the texture coordinates.

The diagram uses the [Unity vertex data](../Validation/ribbon-flight.json) from the first of two runs. The two top particles draw tails. Eight particles below form the ribbons. The UV view applies a test pattern to the same geometry. The [signed Lens](../Validation/simulator/ribbon-flight.json) checks vertex counts, triangle indices and channel summaries at the same 24 checkpoints.

## Add a tail to a projectile

1. Give a Particle System a **Billboard** renderer. Assign a material to **Material** and a transparent unlit material to **Trail Material**. Both slots matter even when the textures match.
2. Enable **Trails** and choose **Per Particle**. Set **Ratio** to 1, **Lifetime** to 0.38 and **Min Vertex Distance** to 0.008 for a scene in meters. With a one-second particle life, the head keeps about 0.38 seconds of history. Increase the distance to send fewer vertices.
3. Turn on **Size Affects Width** and **Inherit Particle Color**. Taper **Width over Trail** from 1 to 0.08 and fade the alpha of **Color over Trail** towards zero. Disable **Die With Particles** to let the tail finish after impact.
4. Move the emitter while it plays. Enable **World Space** to leave the trail in the room. For a tail that moves with the emitter, use local particle simulation and turn off **World Space**. Changing the storage space at runtime resets the trail.
5. In a signed build, check the first launch, a hit and a second launch from the same object. A pooled object that keeps its last tail can draw a line across the scene. Call `Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear)` before reusing it if that trail should disappear.

## Make a ribbon

Set **Mode** to **Ribbon**. Emit particles in the order you want to connect them. With **Ribbon Count** set to 2, alternating particles form separate strips. Use **Attach Ribbons To Transform** to connect an end to the emitter. The renderer supports Stretch, Tile, Distribute Per Segment, Repeat Per Segment and Static texture coordinates.

To try the recorded setup in a fresh scene, copy [RibbonFlight.cs](../Validation/Runtime/RibbonFlight.cs) into Assets. Attach it to an empty GameObject and assign the main camera to **Eye**. Set the camera at the origin with zero rotation, orthographic size 0.4 and near clip 0.01.

- Create two Particle Systems at (0, 0, 1), with zero rotation, local simulation and hierarchy scaling. Disable **Play On Awake**, **Looping**, **Emission** and **Shape**. Set **Max Particles** to 32. Use the two material slots above. Turn on **Generate Lighting Data** for both trails.
- Assign the first system to **Jet** with the tail settings above. Assign the second to **Pennants** in ribbon mode, with **Ribbon Count** set to 2.
- For the recorded vertex layout, set **Texture Sheet Animation** on Pennants to a 4 × 2 grid, 3 cycles and a linear frame curve from 0.13 to 0.92. Enable **Custom Data**, choose **Vector** for Custom1 and give X a linear curve from 0.1 to 0.9 with multiplier 2. The script assigns the other channels.
- Enter Play Mode. Each loop advances in fixed 25 ms simulation steps. The capture runs one step per update, so the loop’s wall time varies with frame rate. The script bakes meshes for inspection. Skip those reads in gameplay unless you need the data.

## Restore a trail

Save particles and their history together. The example calls `GetParticles` and `GetTrails(ref trailState)` in the same update, then restores them with `SetParticlesAndTrails(saved, trailState, stored)`. Pass the number of particles returned by `GetParticles`. The capacity of the history buffer can exceed that count. After restoring, simulate forward before comparing a mesh.

## Read the vertex channels

Use [SetActiveVertexStreams](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/particlesystemrenderer/setactivevertexstreams) for the heads and `SetActiveTrailVertexStreams` for the strips. Keep Position, Color and UV in a textured layout. Enable lighting data to include trail normals and tangents. Use `BakeMesh` and `BakeTrailsMesh` with the same camera when comparing results.

Ribbon Flight reads the following groups with `Mesh.GetUVs`. The packing depends on the active stream list. Changing its order or a component count can move values into a different channel.

| Mesh | Channel | Contents in this layout |
| --- | --- | --- |
| Particle | 0 | Current UV and next UV |
| Particle | 1 | Blend, animation frame, normalized age and inverse lifetime |
| Particle | 2 and 3 | Custom1 vector and Custom2 color |
| Ribbon | 0 | UV and the first two center coordinates |
| Ribbon | 1 | Center Z, vertex ID, distance fraction and trail width |

Standalone code can read up to eight packed texture channels. The built-in Lens pass uses texture and vertex color. A Unity shader that consumes custom data needs a separate material implementation. Lighting data does not enable Unity lighting or trail shadows on SPECS.

## Keep the effect within budget

- The standalone runtime retains up to **256 points per trail** and **16,384 points per scene**. PS142 flags history pressure. Raise **Min Vertex Distance** or shorten **Lifetime** to preserve the shape within that limit. A missing trail material also produces PS142.
- Straight, uniform spans can share a quad when color, width and texture mapping allow it. The mesh bake and history APIs retain the original samples. Curves, changing widths and gradients cost more.
- [Play to Lens](Player.md) reconstructs trails from streamed particle snapshots, up to 256 particles per emitter. Compare a signed build for fast turns and tail timing. Random selection, nonuniform scaling and sub-emitter ribbon splitting can differ. Sub-emitter simulation and shadow bias have no equivalent in the standalone pass.
- In the [Rebinding UI game](InputMenus.md), the [impact test](../Validation/simulator/rebinding-shot.json) follows a gamepad shot through a hit, 50 particles, projectile reuse and effect cleanup. Check both the [frame timing](Performance.md#compare-simulator-runs) during impact and the time to clear. For other emission limits, see [Particle effects](Effects.md).
