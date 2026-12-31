# Particle effects

Use a Unity Particle System for effects that must respond to play, such as paper tumbling onto a floor. Use the [Visual Effect Graph bake](Projects.md#capture-effects) for a repeatable planar animation. Each path has a different test for success.

## Compare billboard corners

Pick a renderer and change the velocity. Turn the view to see depth. The small solid corner marks UV (0, 0). The yellow arrow starts at the particle position and points along its velocity.

These drawings project the measured vertices of a 0.2 × 0.4 meter particle. Unity supplied the left side through [ParticleSystemRenderer.BakeMesh](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ParticleSystemRenderer.BakeMesh.html). The [Lens Studio Simulator](../Validation/simulator/sheets.json) supplied the right side from its rendered mesh. Both use the same scale and viewing angle. Rotating this view changes the drawing only.

Six settings × three positions × four velocities × four rotations give 288 pairs. The largest gap across 3,456 coordinates was 0.283 µm. This checks the geometry of the tested poses. Materials, depth ordering, stereo projection and device frame time need separate checks.

## Throw a piece of paper

1. In a URP scene, add **Effects / Particle System** and name it **Paper**. Put it one meter above a floor with a Box Collider.
2. In **Main**, turn off **Play On Awake**. Choose **World** simulation space and **Hierarchy** scaling. Set **Max Particles** to 50. Turn off **Emission** and **Shape**. The code will supply one launch per call.
3. Set **Renderer / Render Mode** to **Mesh** and select a small triangle mesh. A thin folded shape is easier to judge than a sphere. Use **World** alignment and an unlit material. For a streak instead, try **Stretched Billboard** with **Length Scale** 1.5 and **Speed Scale** 0.25.
4. Add this script to **Paper**. Wire a Button’s **On Click** to **PaperBurst.Throw**. A [ray or direct poke](UI.md) can press the same Button.

```csharp
using UnityEngine;

[RequireComponent(typeof(ParticleSystem))]
public sealed class PaperBurst : MonoBehaviour
{
    ParticleSystem paper;

    void Awake()
    {
        paper = GetComponent<ParticleSystem>();
        var main = paper.main;
        main.startRotation3D = true;
        main.startSize3D = true;
        main.gravityModifier = 0.5f;

        var rotation = paper.rotationOverLifetime;
        rotation.enabled = true;
        rotation.separateAxes = true;
        rotation.x = 0.8f;
        rotation.y = 1.2f;
        rotation.z = 0.35f;

        var hit = paper.collision;
        hit.enabled = true;
        hit.type = ParticleSystemCollisionType.World;
        hit.bounce = 0.4f;
        hit.dampen = 0.15f;
        hit.sendCollisionMessages = true;
    }

    public void Throw()
    {
        paper.Play(false);
        var launch = new ParticleSystem.EmitParams
        {
            position = transform.position,
            velocity = new Vector3(0.25f, 1, 0),
            rotation3D = new Vector3(15, 35, 25),
            startSize3D = new Vector3(0.12f, 0.08f, 0.06f),
            startLifetime = 2
        };
        paper.Emit(launch, 1);
    }
}
```

Angles passed to `EmitParams.rotation3D` use degrees. The three rotation curves above use radians per second. Watch a corner as the paper turns. Move the emitter after a throw. In World space the piece should stay on its original path.

For continuous play, configure rate over time, distance and bursts in Unity or change the emission module in C#. `GetBurst` returns a copy. Call `SetBurst` to write it back. Keep a handle to the module when changing several values.

## Start with particles in flight

Enable **Looping**, **Prewarm** and **Play On Awake** in the **Main** module. The emitter simulates one cycle before its first frame. When the Lens loads another scene, it can spread this work over several display frames. Gameplay waits for the complete result. An explicit `ParticleSystem.Simulate` call completes before your script continues.

For effects with **Collision** set to **World**, use **Collides With** to limit the layers and turn off **Enable Dynamic Colliders** when the effect only touches scenery. Test the first scene separately. Its startup and scripted calls can still hit the Lens execution limit if a single update has too much work.

## Choose a simulation path

| Task | Standalone Lens | Play to Lens |
| --- | --- | --- |
| Change motion | Scripted velocity, orbital axes, offset, radial speed, gravity, force, inheritance, limits, drag and approximate noise | Unity runs its modules |
| Change appearance | Three-axis size and rotation, color, lifetime and speed curves, grid and authored sprite sheets | Current pose, size, color, velocity and mesh selection arrive in a frame update |
| Leave [trails and ribbons](RibbonFlight.md) | Per-particle history, connected strips, color and width curves, texture modes and mesh reads | Rebuild from streamed positions |
| Control emission | Play, pause, clear, stop, Emit, bursts and particle-buffer edits | Unity owns emitter state and callbacks |
| Respond to impacts | Planes and swept scene colliders in 3D | Unity owns physics |
| Render many particles | Up to 1,024 primary slots per emitter and 4,096 particles across the scene | Up to 256 transmitted rows per emitter |

The [runtime emitter test](../Validation/simulator/flight.json) creates a system with `AddComponent<ParticleSystem>()`. Its 96 paths include local and world axes, moving centers of rotation, reverse and zero speed, and an FPS-driven sprite sheet. The test reads back 1,632 values. One easy mistake is multiplying `totalVelocity` by the speed modifier. Unity applies the modifier when advancing position. Read the velocity and position separately.

### Draw particles in a Canvas

For a custom `MaskableGraphic`, disable the Particle System Renderer before the first frame and supply your Canvas mesh from `BakeMesh`. Leave the GameObject active. The emitter can run with `Renderer.isVisible` false, including when a camera excludes the UI layer. After `StopEmitting`, keep rebuilding the graphic until the last particle expires.

For an effect that switches between the world and a Canvas, use `ParticleSystemCullingMode.AlwaysSimulate` when its clock must keep advancing. Disabling a renderer after it went out of view preserves its last culling decision. An enabled renderer with `forceRenderingOff` still takes part in visibility checks and can pause the clock.

### Reuse slots

[Ring buffer mode](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ParticleSystemRingBufferMode.html) changes how particles retire. **Pause Until Replaced** holds lifetime at its endpoint. Motion can continue. **Loop Until Replaced** repeats the selected portion of the lifetime. A displaced particle can finish its remaining life alongside the replacement. Leave room in the scene budget for that overlap.

The [XRI Starter Assets trial](../Validation/simulator/xr-confetti.json) exercises two mesh systems. Each burst fills 50 slots and produces 50 retiring pieces. The Simulator read 12,100 vertices per system during the overlap and 6,050 after the retiring pieces expired.

### Restore particles and trails together

Capture the live particles and trail history on the same frame. Reuse the particle array, keep its order intact and pass the count returned by `GetParticles`. Restore the two buffers together so each live particle keeps its trail.

```csharp
var buffer = new ParticleSystem.Particle[system.main.maxParticles];
int count = system.GetParticles(buffer);
var trails = system.GetTrails();

// Later, on the same emitter
system.SetParticlesAndTrails(buffer, trails, count, 0);
```

For repeated saves, allocate the array once and grow it when you raise **Max Particles**. Saving the buffers leaves playback state separate. If you need to resume a simulation at the same time, also capture `GetPlaybackState()` and restore it with `SetPlaybackState()`. Check emission and pause state before resuming. [Waterline](../Validation/simulator/waterline.json) compares particle data and baked trail geometry through clear, stop and restore.

### Read impacts

Set **Collision / Type** to **World**, **Mode** to **3D** and turn on **Send Collision Messages**. Select the layer of the floor in **Collides With**. A single callback can represent several particles hitting the same object. Attach this second script to the emitter.

```csharp
using System.Collections.Generic;
using UnityEngine;

public sealed class PaperContacts : MonoBehaviour
{
    readonly List<ParticleCollisionEvent> hits = new List<ParticleCollisionEvent>();
    public int count;
    public Vector3 lastHit;

    void OnParticleCollision(GameObject other)
    {
        var paper = GetComponent<ParticleSystem>();
        int n = paper.GetCollisionEvents(other, hits);
        count += n;
        if (n > 0) lastHit = hits[0].intersection;
    }
}
```

Compare the point, incoming velocity and normal in world space. The [folded mesh trial](../Validation/simulator/confetti.json) checks a translated callback, 1,728 position coordinates, 432 motion values and 106 ring positions against Unity. Contact motion is approximate. Each substep resolves at most three impacts per particle. Large steps, changing collider motion, shallow contacts and thin geometry can diverge.

### Choose collision quality

Use **High** for moving platforms, doors or a collider that can disappear during play. It tests the current geometry. **Medium** and **Low** trade accuracy for a smaller per-frame query cost. Each emitter remembers up to 4,096 contact planes on a voxel grid. **Low** looks for new contacts every fifth simulation tick.

A cached bounce can persist after the floor moves or is removed. Clearing particles leaves the grid intact. A change to **Voxel Size** starts a new grid. Set `QualitySettings.particleRaycastBudget` to limit new searches across emitters. PolySpecs schedules groups of four particles, so the exact count and order can differ between machines. A manual `Simulate` call can reuse stored planes without spending another frame's budget.

To test an effect, release the same particles twice, move the surface between bursts and compare the rebounds. [Downpour](../Validation/Players/Downpour/Runtime/DownpourTrial.cs) changes the floor, layers and cache settings. [Squall](../Validation/Players/Squall/Runtime/SquallTrial.cs) varies the distance and query budget.

## Spawn sparks and track a trigger

In the [Sub Emitters module](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/ParticleSystem.SubEmittersModule.html), start with a **Birth** flash and a **Death** plume. Give each child a short lifetime and choose which properties it inherits. Test one particle first. Then fire several overlapping particles, let the parent stop emitting and check that its existing effects can finish.

Use `TriggerSubEmitter` to fire a manual effect for a chosen particle. [Skyburst](../Validation/Runtime/Clients/SkyburstTrial.cs) compares active counts, inherited values and motion in the [signed replay](../Validation/simulator/skyburst.json).

For trigger volumes, enable the event types you need. In `OnParticleTrigger`, use `GetTriggerParticles` with the matching event type. Request collider data to distinguish overlapping volumes. Return edits with `SetTriggerParticles` for the **same** event type. Keep the list for reuse between frames.

The [Flux test](../Validation/Runtime/Clients/FluxTrial.cs) moves part of a group through two volumes using a particle job, checks Inside, Outside, Enter and Exit, then changes the particles again in the callback. The [recording](../Validation/simulator/flux.json) checks simulation values. Inspect the child's material, transparency and sorting separately in the Simulator.

## Aim a gust at one emitter

Add a **Particle System Force Field** beside the target. Choose a range that reaches the particles and set a direction, for example **Direction X** of 2. Use **World** simulation space for an emitter that can move past the field. Add the field to the external forces list once when the round starts.

```csharp
using UnityEngine;

public static class Gust
{
    public static void Set(ParticleSystem dust, ParticleSystemForceField wind)
    {
        var forces = dust.externalForces;
        forces.enabled = true;
        forces.influenceFilter = ParticleSystemGameObjectFilter.List;
        forces.RemoveAllInfluences();
        forces.AddInfluence(wind);
        forces.multiplierCurve = 1f;
    }
}
```

This example replaces the list for a one-field effect. For several emitters, check each one's filter and `IsAffectedBy(wind)`. A field can be in the list while the particles are outside its range. Compare the velocity of a particle inside and outside the volume to distinguish the two cases.

[Wind Tunnel](../Validation/Runtime/WindTunnelTrial.cs) tests filters, motion, playback, custom simulation space, mesh changes and collisions. The [recording](../Validation/simulator/windtunnel.json) includes 1,875 readings in 21 groups. The lighting checks read module settings. Check the appearance of lit particles separately on the target display.

## Keep the frame small

- Prefer one triangle submesh and one material. Each emitter accepts up to 16 source meshes. Each source may use up to 65,535 vertices and 131,072 triangles. The renderer splits 16-bit batches and stops at 131,072 vertices or 262,144 triangles per emitter per frame.
- Use fewer vertices per piece before raising capacity. One hundred instances of a 121-vertex mesh require 12,100 transformed vertices each frame. Reusing the mesh on disk saves package space, while every rendered copy still costs CPU and upload time.
- Prefer a single atlas for transparent particles. Age, view depth and distance sorts act within batches. Blending across textures or different source meshes can differ.
- Inspect PS142 for fallbacks. Check trail materials and point limits, mesh and sprite emission surfaces, sub-emitters, trigger volumes, 2D particle contacts and dynamic lights. You can [read custom vertex streams](RibbonFlight.md#read-the-vertex-channels) on the CPU. Custom shader code needs a material port. Camera-motion stretch and custom simulation transforms have no standalone mapping. PS173 flags the portable noise field. Matching a seed does not guarantee identical random trajectories.
- For a baked Visual Effect Graph, exercise the first press after loading a scene. PolySpecs schedules small effect sheets in the background, favoring small loops. It schedules at most one extra texture per frame with two outstanding requests and a 6 MiB estimate for decoded RGBA base levels. Driver overhead, mipmaps and textures requested for visible objects are additional. A large or uncached effect can still start late.
- Compare [Play to Lens](Player.md) with a signed standalone build. The live path skips the standalone simulation. Neither a small package nor a passing desktop replay predicts the frame rate on glasses.
