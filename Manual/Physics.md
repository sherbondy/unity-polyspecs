# Physics and casts

Test the movement that decides a jump, a grab or a win. A query can pick the right surface while differing on the contact point, the normal or the next frame of motion.

## Choose a 3D solver

Open **Tools / PolySpecs / Build and Preview**. For a standalone Lens, leave the native module on and **3D physics** set to **Adaptive**. Look for `physX` in the build report and `NDK | PhysX 4.1.2` in the Simulator log. Test a release, impact and reset before comparing frame rates.

| Setting | Included in the Lens | Choose it for |
| --- | --- | --- |
| Adaptive | The [PhysX CPU solver](https://github.com/NVIDIAGameWorks/PhysX/tree/a2c0428acab643e60618c681b501e86f7fd558cc) when the scene contains dynamic bodies, 3D joints, or translated calls that need a Rigidbody, shape sweeps, penetration or simulation. Compact contacts otherwise. | Most standalone games. |
| PhysX | The native solver even when a script extension supplies the first body. Requires a native module. | A game that depends on friction, bouncing, precise shape tests or joints across levels. |
| Compact | A lightweight JavaScript solver. Simpler impulse response. No 3D joints. | Trigger zones and scenes that can accept approximate movement. |

Pass `-polyPhysics3D PhysX` on the [command line](Build.md) or set `BuildOptions.physics3D` to `PhysicsBackend3D.PhysX`. Disabling native code leaves Adaptive with compact contacts. PS315 blocks a forced native selection without the module. PS316 identifies unsupported joint setups. PS317 flags a hinge with preprocessing enabled on a body that also locks rotation. In Lens Studio’s regular preview pane, a joint scene or a forced PhysX build can show **Layout only**. Launch the **Simulator** to run gameplay with the macOS library. ARM64 builds still need a check on glasses.

## Time a crane release

Open [Port Shift](Arcade.md) from the starter project. Aim at **Drop** and pinch, or touch the button with your index finger. The trolley moves along the rail. Its hinge lets the hook swing. A fixed joint holds the crate until release. Land on docks 01, 03 and 02 in that order.

![A suspended cargo crate and its predicted landing marker in the Lens Studio Simulator](../docs/public/images/port-start.jpg)

The arrow projects the crate’s current velocity to dock height. It turns mint within 9.3 cm of the target. The actual game waits for `OnCollisionEnter`, then checks the dock identity and a 10.8 cm margin. A glancing blow can miss. Try releasing the same distance from a dock while moving in opposite directions.

### Replay a drop

Pick **Two docks** and press **Replay drop**. The faded crate marks the release pose. Yellow dots show the first contact on each dock during that physics step. Move the slider or use the arrow keys to test releases 20 ms apart. The small arrow below the docks shows the game’s prediction.

At 2.36 s the tilted crate touches both docks. Dock 02 reports first, then dock 01. Port Shift collects the entire step before scoring. Its centre is 9.6 cm from the target, so dock 01 counts. Move one tick earlier to 2.34 s. The crate still contacts both docks, but its centre lands outside the scoring margin.

Each of the [240 recorded drops](/reports/port-motion.json) starts from a fresh world and activates the same XRI button. The replay runs at one-sixth speed. The thin blue outline shows where [Unity Play Mode](/reports/port-unity.json) placed the crate at contact. Dock offset measures the crate from the centre of dock 01. Position and angle gaps compare the crate with Unity before rounding. Both runs agreed on the first contact step, the colour of the guide and the score for every release. Of 40 deliveries, 37 had a mint guide at release. Every mint release scored in this run. At impact, 229 of the 240 centres were within 1 mm of Unity and 232 angles were within 1°. The largest centre gap was 3.005 mm and the largest angle gap was 2.706° rounded up.

### Diagnose a stiff hinge

In an early version the load stopped swinging in Unity after the first fixed step. The hook already had a hinge and the crate had a fixed joint. Extra X and Y rotation locks made the constraint system sensitive to joint preprocessing. Unity and the native replay disagreed on 66 of the 240 scores.

Open the Rigidbody on the hook. Leave **Freeze Position Z** on. Clear **Freeze Rotation X** and **Freeze Rotation Y**. Repeat the same drop in both runtimes. For another mechanism, you can also compare a run with **Enable Preprocessing** disabled on the hinge. Check the rest of the motion before keeping either change.

Unity applies position locks in world space and [rotation locks in the principal inertia frame](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Rigidbody-constraints.html). A locked moment reads back as zero. The exporter preserves custom moments for a later unlock.

### Attach a crate

The [load script](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/PortShift.cs) copies the velocity at the attachment point before connecting the bodies. To try the same technique, add this component to a dynamic crate with a BoxCollider and assign another Rigidbody above it. Start with matching rotations, set a non-overlapping offset and wire a button to `Drop`.

```csharp
using UnityEngine;

public class LoadLatch : MonoBehaviour
{
    public Rigidbody hook;
    public Vector3 offset = new Vector3(0, -0.084f, 0);
    FixedJoint latch;

    void Start()
    {
        var body = GetComponent<Rigidbody>();
        body.position = hook.position + hook.rotation * offset;
        body.linearVelocity = hook.GetPointVelocity(body.position);
        body.angularVelocity = hook.angularVelocity;
        latch = gameObject.AddComponent<FixedJoint>();
        latch.connectedBody = hook;
        latch.autoConfigureConnectedAnchor = false;
        latch.anchor = Vector3.zero;
        latch.connectedAnchor = offset;
        latch.enableCollision = false;
    }

    public void Drop()
    {
        if (latch) Destroy(latch);
    }
}
```

Use **Rigidbody interpolation** to smooth the image between fixed steps. Read `Rigidbody.position` for physics decisions. Extrapolation can overshoot a collision. Recheck the fixed timestep, center of mass, layer overrides and material combine settings if the load moves differently in the Lens.

### Boundaries of the 3D bridge

- The native solver handles dynamic and kinematic bodies, compound shapes, continuous collision detection, collision and trigger callbacks, and selected drives, limits and break events for FixedJoint, HingeJoint, SpringJoint, CharacterJoint and ConfigurableJoint. Hinge limit contact distance is retained for readback. Test bounce and restitution close to a limit.
- Reduced-coordinate articulations, WheelCollider and cloth need separate implementations. CharacterController still uses the portable mover. The query layer can use portable triangle tests for round shapes against concave surfaces.
- Each native world has fixed limits of 4,096 actors, 1,024 shapes, 2,048 joint slots and 2,048 cooked meshes. Mesh storage and packet sizes also have limits. Profile dense compound bodies. Rebuild a small representative subset before importing an entire environment.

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
| Penetration | All 792 yes/no decisions and 128 sphere corrections within 2 mm and 3° | 181 of 185 box corrections met both limits. The largest depth difference was 52.10 mm and the largest direction difference was 65.42°. |
| [3D sweeps](/reports/sweeps.json) | 1,620 hit or miss decisions. Of 1,068 hits, 1,063 distances agreed within 1 mm. | 13 points differed by over 5 mm, nine normals by over 3°. |
| [2D joints](/reports/joints.json) | 19 bodies over 100 steps, all 1,900 poses within 1 mm and 1° | Long chains, collisions between connected bodies and break timing |
| [2D effectors](/reports/effectors.json) | 14 bodies over 60 steps, all 840 poses within 1 mm and 1° | Area, point, platform, surface and buoyancy under changing loads |

### What changes with PhysX

The [native comparison](/reports/native-physics.json) replays the same exported scenes against Unity on an Apple silicon Mac. The [body](/reports/rigid.json) and [joint](/reports/hinges.json) Simulator checks cover events and outcomes separately.

| Test | Native result | Check in your project |
| --- | --- | --- |
| 40 bodies, 120 steps each | 4,800 poses within 1 mm and 1°. Worst errors were 0.020 mm and 0.0024° rounded up. | Long-running stacks, sleep transitions and motor loads. |
| Mesh correction | All 128 sphere and 185 box corrections within 2 mm and 3°. | [4,096 extra queries](/reports/depth.json) agreed on overlap, with all 2,187 corrections within tolerance. |
| Shape sweeps | 1,620 decisions matched. Of 1,068 hits, 1,067 distances agreed within 1 mm. A capsule differed by 1.09 mm. | In [9,216 more casts](/reports/volume.json), one extra hit appeared on a corner. Of 5,651 hits, 5,642 agreed on the triangle. |

These are short, controlled comparisons. A different timing sequence can change collision order, joint breakage and scoring.

### What happened on Unity’s own examples

The [94-scene study](/reports/mechanisms.json) uses the OldPhysics2D folder in [PhysicsExamples2D](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a). It separates execution from numerical agreement.

- **Execution.** With the example scripts, the local runner checked each exported scene for 120 frames. The Simulator switched through the scenes in 12 batches, 60 frames each. These checks look for exceptions and invalid motion, plus selected mesh and control changes. They exclude upstream visual assets, audio and project settings.
- **Motion.** With scripts disabled, 54 scenes began with active dynamic bodies. At the first step and every tenth step through step 100, 3,648 of 3,861 sampled poses stayed within 1 cm and 1°. Only 39 scenes met both tolerances on every sample. The remaining 40 of the 94 scenes had no dynamic body to compare.
- **Largest drift.** The spinning RelativeJoint2D arrangement diverged by up to 3.61 m after impacts. Recheck linked bodies, limits and composite operations before depending on the same outcome. Use a recorded input sequence, compare the first divergent step and check the outcome again after contact.

See [validation](../Validation/README.md) for project and version details. Report a reproduction with the timestep, body and collider settings, first unexpected contact and a minimal scene you can share.
