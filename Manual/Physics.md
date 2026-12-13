# Physics and casts

Test the movement that decides a jump, a grab or a win. A query can pick the right surface while differing on the contact point, the normal or the next frame of motion.

## Choose a 2D solver

Open **Tools / PolySpecs / Build and Preview**, choose a standalone build, then set **2D physics**. Start with the default. Change just this setting to compare size and movement with the same scene and input.

| Setting | What the Lens runs | When to choose it |
| --- | --- | --- |
| Adaptive | Adds the Box2D module for dynamic bodies, compiled Rigidbody2D references, joints, effectors, ConstantForce2D or manual simulation. Otherwise uses compact contacts. | Most projects, including games with 3D interaction and a flat score panel. |
| Box2D | Includes the full planar solver even if no dynamic body is present at export. | A runtime extension creates the first body, or you need consistent behavior across builds. |
| Compact | Small collision and trigger solver. PS119 blocks joints, effectors and manual simulation. | A game that needs a handful of triggers and can tolerate simpler contact responses. |

Pass `-polyPhysics2D Adaptive` on the [command line](Build.md) or set `BuildOptions.physics2D` to `PhysicsBackend2D.Adaptive`. The 3D solver is separate. Play to Lens runs gameplay in Unity, so always test physics again in a standalone build.

## Compare a cast

Choose a collider in purple and a shape in mint. The solid segment ends at Unity’s centroid. The yellow mark shows its contact point and outward normal. Each grid square spans 0.5 m. Adjust height relative to the target’s centre. Each preset selects a recorded combination of origin, direction, size and rotation. The two distances below the drawing come from the same inputs.

The [cast records](/reports/casts.json) cover 1,080 queries from Unity 6000.2.6f2 and the portable JavaScript runtime. Both identified the same target or clear path every time. Of 720 hits, 719 distances agreed within 1 mm. Select **Largest difference** for a circle grazing a polygon corner. The gap there was 4.79 mm. Test grazing contacts if a small change in distance could let a character slip through a gate.

## Move against a wall

Put a BoxCollider2D on a Rigidbody2D. Put a second box on layer 27, two units to the right. A `SlideMovement` with `useNoMove` lets you test the destination before moving anything.

```csharp
using UnityEngine;

public class PreviewMove : MonoBehaviour
{
    public Rigidbody2D mover;
    public Vector2 destination;

    void Start()
    {
        var settings = new Rigidbody2D.SlideMovement {
            gravity = Vector2.zero,
            surfaceAnchor = Vector2.zero,
            useNoMove = true
        };
        settings.SetLayerMask(1 << 27);
        var result = mover.Slide(new Vector2(2, .5f), 1, settings);
        destination = result.position;
    }
}
```

With unit boxes and the default contact offset, expect about 0.985 m of horizontal travel in this setup. See [Unity’s Slide API](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Rigidbody2D.Slide.html) for movement options. All 56 wall trials matched the iteration count and ended within 1 mm. Slopes, multiple obstacles, moving ground, gravity and anchoring need separate comparisons. The [Simulator test](/reports/slides.json) also checks array and list overloads, contact filters and distance.

## Build a moving mechanism

1. Place each moving part on a separate Rigidbody2D. Start with explicit mass, a shared fixed step and one joint. Set the connected body or use an anchor in the world.
2. Try Distance, Spring, Hinge, Slider, Wheel, Fixed, Friction, Target or Relative Joint 2D. Check anchors, auto configuration, limits, motor direction, enabled collisions and break behavior. PS120 identifies a joint or connection the exporter could not represent.
3. To add an effector, enable **Used By Effector** on its Collider2D. Match the trigger and layer settings to the effect. Check a platform from both sides. For a conveyor, test a box that is already touching when you change speed. For [buoyancy](https://docs.unity3d.com/6000.0/Documentation/Manual/2d-physics/effectors/buoyancy-effector-2d-reference.html), move the object across the waterline and compare the torque.
4. Compare collision callbacks and impulses in both directions. The receiving body's [force mask](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Collider2D-forceReceiveLayers.html) and the other body's sending mask both matter. Callback filtering can change which scripts hear about a collision.
5. Use one time source. When gameplay owns the step, set `Physics2D.simulationMode` to `SimulationMode2D.Script` and call `Physics2D.Simulate` with the same interval in Unity and the Lens.

The planar module uses a modified [Box2D TypeScript port](https://github.com/lusito/box2d.ts) in the Lens script. Capsules use a rectangle and round end pieces for dynamics. Runtime shape splitting, friction changes, solver ordering and floating-point precision can alter the response. A tall stack or a group of bodies constrained to each other can amplify a small discrepancy. Profile spawning and settling separately.

For generated footprints, start with `Collider2D.GetShapes`, `CustomCollider2D` or `Collider2D.CreateMesh`. Check holes and coincident vertices on complex outlines. A matching silhouette can have a different triangle order. For automatic tiling, compare both `SpriteRenderer.size` and the collider after edits. See the [tiling replay](/reports/tiling.json) and [editable mesh guide](Rendering.md#change-a-mesh-at-runtime).

## Use a 3D mesh surface

Choose a MeshCollider for irregular terrain or a surface where the texture coordinate matters. The exporter reads the collision mesh separately from the renderer. Triangle surfaces keep an acceleration tree, winding, triangle indices and available UV sets. **Convex** uses a generated hull. A hull can fill a hollow surface and change triangle data. Use a compound of small primitives for a moving object where the gap matters.

- Test a front and a back hit. Check `Physics.queriesHitBackfaces`, mirrored transforms, the layer mask and the trigger setting. Cast against the exact Collider to isolate a problematic surface.
- Try `SphereCast`, `CapsuleCast` or `BoxCast` for a shape with thickness. Use an overlap check at the start. When using non-allocating overloads, read only the returned number of entries and retest with a bigger buffer if it fills.
- Use `Physics.ComputePenetration` to inspect an existing overlap. Avoid using a single deep overlap correction as the only protection against crossing a thin surface.
- Keep a collision mesh at or below 131,072 vertices and 131,072 triangles. Split larger surfaces. Invalid geometry and failed hull construction can also trigger PS121. This diagnostic means that collider falls back to bounds.
- Keep XRI targets simple where possible. A grab handle often needs a different contact volume from its visible mesh. Check both direct and distance selection with the [interaction guide](Input.md).

## Read the comparisons

The [numerical report](/reports/physics.json) compares an isolated Unity physics scene with the offline portable runtime. The linked Simulator traces check selected paths in the Lens. They do not measure device frame rate.

| Trial | What agreed | Where to inspect further |
| --- | --- | --- |
| [Mesh queries](/reports/surfaces.json) | 792 ray decisions, 504 hit triangles and 1,188 overlap decisions | Back faces, seams and thin surfaces |
| Penetration | All 792 yes/no decisions and 128 sphere corrections within 2 mm and 3° | Only 135 of 185 box corrections met both limits. The largest depth difference was 60.72 mm and the largest direction difference was 74.52°. |
| [3D sweeps](/reports/sweeps.json) | 1,620 hit or miss decisions. Of 1,068 hits, 1,063 distances agreed within 1 mm. | 13 points differed by over 5 mm, nine normals by over 3°. |
| [2D joints](/reports/joints.json) | 19 bodies over 100 steps, all 1,900 poses within 1 mm and 1° | Long chains, collisions between connected bodies and break timing |
| [2D effectors](/reports/effectors.json) | 14 bodies over 60 steps, all 840 poses within 1 mm and 1° | Area, point, platform, surface and buoyancy under changing loads |

### What happened on Unity’s own examples

The [94-scene study](/reports/mechanisms.json) uses the OldPhysics2D folder in [PhysicsExamples2D](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a). It separates execution from numerical agreement.

- **Execution.** With the example scripts, the local runner checked each exported scene for 120 frames. The Simulator switched through the scenes in 12 batches, 60 frames each. These checks look for exceptions and invalid motion, plus selected mesh and control changes. They exclude upstream visual assets, audio and project settings.
- **Motion.** With scripts disabled, 54 scenes began with active dynamic bodies. At the first step and every tenth step through step 100, 3,648 of 3,861 sampled poses stayed within 1 cm and 1°. Only 39 scenes met both tolerances on every sample. The remaining 40 of the 94 scenes had no dynamic body to compare.
- **Largest drift.** The spinning RelativeJoint2D arrangement diverged by up to 3.61 m after impacts. Recheck linked bodies, limits and composite operations before depending on the same outcome. Use a recorded input sequence, compare the first divergent step and check the outcome again after contact.

See [validation](../Validation/README.md) for project and version details. Report a reproduction with the timestep, body and collider settings, first unexpected contact and a minimal scene you can share.
