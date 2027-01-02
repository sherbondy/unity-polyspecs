# Physics and casts

Test the movement that decides a jump, a grab or a win. A query can pick the right surface while differing on the contact point, the normal or the next frame of motion.

For the Unity 6.7 namespace `Unity.U2D.Physics`, start with [Physics Core 2D](PhysicsCore.md). The 2D solver settings here apply to `Rigidbody2D` and `Collider2D` projects.

## Choose a 3D solver

Open **Tools / PolySpecs / Build and Preview**. For a standalone Lens, leave the native module on and **3D physics** set to **Adaptive**. Look for `physX` in the build report and `NDK | PhysX 4.1.2` in the Simulator log. Test a release, impact and reset before comparing frame rates.

| Setting | Included in the Lens | Choose it for |
| --- | --- | --- |
| Adaptive | The [PhysX CPU solver](https://github.com/NVIDIAGameWorks/PhysX/tree/a2c0428acab643e60618c681b501e86f7fd558cc) when the scene contains dynamic bodies, 3D joints, or translated calls that need a Rigidbody, shape sweeps, penetration or simulation. Compact contacts otherwise. | Most standalone games. |
| PhysX | The native solver even when a script extension supplies the first body. Requires a native module. | A game that depends on friction, bouncing, precise shape tests or joints across levels. |
| Compact | A lightweight JavaScript solver. Simpler impulse response. No 3D joints. | Trigger zones and scenes that can accept approximate movement. |

Pass `-polyPhysics3D PhysX` on the [command line](Build.md) or set `BuildOptions.physics3D` to `PhysicsBackend3D.PhysX`. Disabling native code leaves Adaptive with compact contacts. PS315 blocks a forced native selection without the module. PS316 identifies unsupported joint setups. PS317 flags a hinge with preprocessing enabled on a body that also locks rotation. In Lens Studio’s regular preview pane, a joint scene or a forced PhysX build can show **Layout only**. Launch the **Simulator** to run gameplay with the macOS library. ARM64 builds still need a check on glasses.

If stacked bodies or joint chains drift from a desktop build, compare the same fixed timestep and initial poses first. Then enable [Unity build callbacks](Build.md#use-unity-build-callbacks). Physics registration order can affect how the solver resolves simultaneous contacts. Compare the first step that diverges.

## Change a collision before the bounce

For an impact sound or score, start with `OnCollisionEnter`. For read-only contact batches, set `providesContacts` on the colliders you need and subscribe to `Physics.ContactEvent`. To change the response itself, turn on `hasModifiableContacts` and subscribe to the modification callbacks. Leave native libraries enabled and choose **Adaptive** or **PhysX**.

This plate caps the impulse at each contact. Put the script on a single BoxCollider with no other scripts managing its contact flag. Drop a Rigidbody onto the plate and compare outgoing velocity with the component enabled and disabled.

```csharp
using Unity.Collections;
using UnityEngine;

[RequireComponent(typeof(BoxCollider))]
public sealed class SoftLanding : MonoBehaviour
{
    BoxCollider plate;
    EntityId id;
    bool previous;

    void OnEnable()
    {
        plate = GetComponent<BoxCollider>();
        id = plate.GetEntityId();
        previous = plate.hasModifiableContacts;
        plate.hasModifiableContacts = true;
        Physics.ContactModifyEvent += Limit;
        Physics.ContactModifyEventCCD += Limit;
    }

    void OnDisable()
    {
        Physics.ContactModifyEvent -= Limit;
        Physics.ContactModifyEventCCD -= Limit;
        if (plate) plate.hasModifiableContacts = previous;
    }

    void Limit(PhysicsScene scene, NativeArray<ModifiableContactPair> pairs)
    {
        for (int i = 0; i < pairs.Length; ++i)
        {
            var pair = pairs[i];
            if (pair.colliderEntityId != id && pair.otherColliderEntityId != id)
                continue;
            for (int j = 0; j < pair.contactCount; ++j)
                pair.SetMaxImpulse(j, 1f);
        }
    }
}
```

Both events cover all participating pairs. Check both collider IDs. Do scene lookups before simulation and keep modification callbacks free of object mutations. Unity can run the callbacks on worker threads. A modifiable pair refers to a live contact only during its callback. For `ContactEvent`, finish reading the contact buffer before the next simulation of that physics scene. Copy the values you need for later.

- [Read contacts](../Validation/simulator/tumbler.json) follows a pressure plate, filtered colliders and contact jobs. Inspect the [collection loop](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Tumbler/Runtime/TumblerTrial.cs) for a read-only job.
- [Modify contacts](../Validation/simulator/deflector.json) covers ignoring points, impulse limits, friction, bounce, target velocity and mass scaling. The [test component](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Deflector/Runtime/DeflectorTrial.cs) also handles continuous collisions.
- [Generate contacts directly](../Validation/simulator/quarry.json) compares primitive shape pairs in both orders. `ImmediatePhysics.GenerateContacts` uses explicit geometry and poses. It needs no scene step. Use each pair’s returned count to advance through the results. The low-level capsule axis is local X.
- [Isolate a scene](../Validation/simulator/harbour.json) uses `PhysicsSceneLoadScope` to share a 3D physics world across loads. Dispose the scope before starting another one. Keep local physics worlds separate when you compare steps.

## Time a crane release

Open [Port Shift](Arcade.md) from the starter project. Aim at **Drop** and pinch, or touch the button with your index finger. The trolley moves along the rail. Its hinge lets the hook swing. A fixed joint holds the crate until release. Land on docks 01, 03 and 02 in that order.

![A suspended cargo crate and its predicted landing marker in the Lens Studio Simulator](../docs/public/images/port-start.jpg)

The arrow projects the crate’s current velocity to dock height. It turns mint within 9.3 cm of the target. The actual game waits for `OnCollisionEnter`, then checks the dock identity and a 10.8 cm margin. A glancing blow can miss. Try releasing the same distance from a dock while moving in opposite directions.

### Replay a drop

Pick **Two docks** and press **Replay drop**. The faded crate marks the release pose. Yellow dots show the first contact on each dock during that physics step. Move the slider or use the arrow keys to test releases 20 ms apart. The small arrow below the docks shows the game’s prediction.

At 2.36 s the tilted crate touches both docks. The recording shows dock 01 and dock 02 reporting on the same step. Port Shift collects both contacts before scoring, so the order of the callbacks does not decide the delivery. Its centre is 9.6 cm from the target, so dock 01 counts. Move one tick earlier to 2.34 s. The crate still contacts both docks, but its centre lands outside the scoring margin.

The comparison dispatches the button press, lets the frame finish and then steps the solver. With manual simulation, calling `Physics.Simulate` in the same frame as `Destroy(joint)` still constrains a 3D load. Wait for the next frame to simulate a free load. In 2D, `Destroy` disables the joint immediately and removes its component at the end of the frame.

Switch between **Saved scene** and **Clone** at the same release time. Each starts a fresh world, presses the same XRI button and shows the fall at one-sixth speed. The blue outline marks Unity’s pose at first contact. Dock offset measures the crate’s distance from the centre of dock 01. Position and angle gaps use the unrounded poses.

Loading the saved scene and calling `Instantiate` gave different landing poses on 24 of the 240 drops in Unity. At 2.36 s, the order of the two dock callbacks also reverses in the bridge. Compare each run with its own Unity recording. In both runs PolySpecs matched Unity on the first contact step, guide colour and score for all 240 releases. All 37 mint guides predicted a delivery. Three amber releases also scored.

| Course | Centres within 1 mm | Angles within 1° | Largest position gap | Largest angle gap |
| --- | --- | --- | --- | --- |
| [Saved scene](../Validation/port-motion.json) · [Unity](../Validation/port-unity.json) | 240 of 240 | 240 of 240 | 0.434 mm | 0.372° |
| [Clone](../Validation/port-clone-motion.json) · [Unity](../Validation/port-clone-unity.json) | 229 of 240 | 233 of 240 | 3.066 mm | 1.973° |

If you create the course in another project, compare its own export with Unity. In the [installed SDK test](../Validation/installed-port.json), the exported script ran on the desktop host. The score, guide and first-contact step matched on all 240 drops for both setups. For the saved scene, 239 landings were within 1 mm and the largest gap was 1.928 mm. Allow a small margin around the scoring boundary.

### Diagnose a stiff hinge

If a load barely swings, inspect every constraint on the chain. Port Shift uses a hinge on the hook and a fixed joint on the crate. Extra rotation locks on the hook can overconstrain the mechanism.

Open the Rigidbody on the hook. Leave **Freeze Position Z** on. Clear **Freeze Rotation X** and **Freeze Rotation Y**. Repeat the same drop in both runtimes. For another mechanism, you can also compare a run with **Enable Preprocessing** disabled on the hinge. Check the rest of the motion before keeping either change.

Unity applies position locks in world space and [rotation locks in the principal inertia frame](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rigidbody-constraints.html). A locked moment reads back as zero. The exporter preserves custom moments for a later unlock.

The hinge axis uses the local frame of the body. For a rotated mount, check it in Unity’s Scene view with **Local** selected. The [rotor test](../Validation/simulator/hingeframes.json) compares 21 axes on three mounts, including axes close to vertical. Over 100 fixed steps, all 882 sampled poses were within 0.012 mm and 0.0044° of the [Unity recording](../Validation/hinge-frames.json). The rotors are isolated. Use the crane replay above to check contacts under load.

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

### Check trigger timing

Unity can call both `OnTriggerEnter` and `OnTriggerStay` during the first fixed step of an overlap. Use Enter for a single pickup. Use Stay for a continuous effect such as a current or a damage zone. Track contacts by collider if one rigidbody owns several shapes. Check the layer masks on both objects.

Two triggers can also meet. Give at least one participant a Rigidbody, which can be kinematic. For a projectile, put an **Is Trigger** box around the play area and release the shot from [OnTriggerExit](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.OnTriggerExit.html) on that box. The shot can have its own trigger for scoring. Test the case where a shot hits nothing. Disabling or removing a collider while it is inside the box can retire the pair without an exit callback.

The [native comparison](../Validation/simulator/lanes-physx.json) and [compact comparison](../Validation/simulator/lanes-compact.json) use 128 moving bodies and 4,608 gates. Both check 1,536 callbacks against Unity, including step numbers and which colliders met. Measure frame time separately in a representative level.

### Check mass properties

Compare [3D forces and impulses](../Validation/simulator/flywheel.json) and [2D forces, sleep and coordinate conversion](../Validation/simulator/spinner.json) with the same fixed time step. Include the transition between dynamic and kinematic motion. For a fixed joint, also check [anchor alignment and connection frames](../Validation/simulator/winch.json).

Record `centerOfMass`, `worldCenterOfMass`, `inertiaTensor` and `inertiaTensorRotation` before and after changing a body. When the pivot is offset, compare the body’s position separately from the center used for force and torque. Inspect `automaticCenterOfMass` and `automaticInertiaTensor` after editing a collider. A manually assigned value and a reset can lead to different states.

The [mass comparison](../Validation/simulator/mass.json) runs eight combinations of automatic settings and body mode, including repeated writes. Use the [C# client](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/MassTrial.cs) to reproduce its sequence.

### Check steps and slopes

`CharacterController.Move` takes a displacement. Supply gravity in that displacement if the controller needs to fall. `SimpleMove` takes a horizontal velocity and applies gravity. Read `collisionFlags` and `isGrounded` after the move you care about. Multiple calls during one frame can replace the previous flags.

1. Start with a floor and a box step, then replace the step with a triangle surface. Set height, radius, center, skin width, step offset and slope limit to the values in the game.
2. Try slow steps and a long stride. Retest with a low ceiling, with a descending start, and on both sides of the slope limit. The controller needs head clearance as well as room to place its foot.
3. Compare the stopping position and the `Sides`, `Above` and `Below` flags. Check the controller’s layer overrides when a wall only blocks one direction.

The [native controller comparison](../Validation/simulator/scree.json) records movement and `OnControllerColliderHit` callbacks. The native path needs a positive skin width, a capsule with a nonzero central segment and obstacles supported by the native query. Other configurations can use the portable sweep. The [portable movement trial](../Validation/simulator/steps.json) replays 1,904 moves across 88 configurations with a 2 mm position tolerance and exact flags, plus eight filtering checks. Test exact tangencies, simultaneous contacts and unusual capsule scales separately.

### Query a moving collider

With `Physics.autoSyncTransforms` disabled, collect transform changes before calling `Physics.SyncTransforms()` if a query needs the new positions immediately. Otherwise let the physics step synchronize them. Automatic synchronization can cost more in scripts that alternate writes with casts.

Rays, shape casts and overlaps share a search structure. The [query trial](../Validation/simulator/rayfield.json) checks 212 results, including compound sweeps, layer changes, trigger handling and movement before and after synchronization. For generated mesh changes, [rebuild the collider](Terrain.md#rebuild-a-mesh-collider) as well.

## Drive a joint chain

Use [ArticulationBody](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ArticulationBody.html) when a machine needs a fixed hierarchy of moving parts. In Unity, add a root body to a rail, a prismatic child to the trolley and a revolute grandchild to its hook. Set the rail to **Immovable**. Orient the child anchors so local X points along the rail and the hook’s X axis points along its hinge.

1. Enable native libraries. Set **3D physics** to **Adaptive** or **PhysX**. **PS375** reports a missing solver, multiple physics bodies on one link or a chain over 64 links including its root.
2. Give the trolley a limited X axis, with lower and upper limits of 0 and 1. Give the hook a twist range from −60° to 60°. Assign nonzero drive stiffness, damping and force limits. Add simple colliders for the moving parts.
3. Send targets in meters for a prismatic link and degrees for a revolute link. Read reduced angular position in **radians**. Compare after a physics step.

```csharp
using UnityEngine;

public sealed class HoistControl : MonoBehaviour
{
    public ArticulationBody trolley, hook;

    public void Lower()
    {
        trolley.SetDriveTarget(ArticulationDriveAxis.X, 0.825f);
        hook.SetDriveTarget(ArticulationDriveAxis.X, -40f);
    }

    public float HookDegrees() => hook.jointPosition[0] * Mathf.Rad2Deg;
}
```

Call `Lower` from a button. A drive sets a target, so the joint takes time to reach it. If nothing moves, inspect `dofCount` and the axis locks before increasing force. For a controller that stores several joint values in one array, use `GetDofStartIndices` on the root. A fixed link has no coordinate and a spherical link can have three. Refresh the offsets after a hierarchy change.

The [Hoist controller](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HoistTrial.cs) steps a loaded rail and a second rig assembled in C#. The [signed comparison](../Validation/simulator/hoist.json) checks 3,108 readings, including the reduced coordinates, an off-center impulse, velocities, sleep, wake, and detaching and reattaching a link.

**PS380** flags an inverse dynamics difference. On the comparison rigs, Unity 6000.7.1f1 returned the input acceleration from `GetJointForcesForAcceleration`. The Lens computes joint forces. Check that control loop independently before relying on it.

### Boundaries of the 3D bridge

- The native solver handles dynamic and kinematic bodies, compound shapes, continuous collision detection, collision and trigger callbacks, and selected drives, limits and break events for FixedJoint, HingeJoint, SpringJoint, CharacterJoint and ConfigurableJoint. Hinge limit contact distance is retained for readback. Test bounce and restitution close to a limit.
- [Cloth](Cloth.md) uses a separate native solver with its own list of spheres and capsules. For WheelCollider, see [vehicle setup](Multiplayer.md#set-up-a-vehicle). CharacterController uses native movement with PhysX for compatible capsules and a portable sweep for other configurations. The query layer can use portable triangle tests for round shapes against concave surfaces.
- Each native world has fixed limits of 16,384 actors, 65,536 shapes, 2,048 joint slots and 2,048 cooked meshes. Mesh storage and packet sizes also have limits. Profile dense compound bodies. Rebuild a small representative subset before importing an entire environment.

## Choose a 2D solver

When you call `Rigidbody2D.GetAttachedColliders`, use collider references to identify parts of a compound body. Unity can return a different order when a level is opened again. PolySpecs preserves the observed order for the open scene. Additional scenes in the build use the hierarchy and component order of the attached shapes.

For independent simulations, create a scene with `LocalPhysicsMode.Physics2D`, move the relevant roots into it and step its `PhysicsScene2D`. Compare the body, its Transform and both velocities after the step. A direct change of position in the same tick as `MovePosition` can change which target the solver uses. The [local scene replay](../Validation/simulator/stepper.json) covers those orderings.

Open **Tools / PolySpecs / Build and Preview**, choose a standalone build, then set **2D physics**. Start with the default. Change just this setting to compare size and movement with the same scene and input.

| Setting | What the Lens runs | When to choose it |
| --- | --- | --- |
| Adaptive | Adds the Box2D module for dynamic bodies, compiled Rigidbody2D references, joints, effectors, ConstantForce2D or manual simulation. Otherwise uses compact contacts. | Most projects, including games with 3D interaction and a flat score panel. |
| Box2D | Includes the full planar solver even if no dynamic body is present at export. | A runtime extension creates the first body, or you need consistent behavior across builds. |
| Accelerated | Uses a native Box2D world and keeps the script solver available for fallback. Requires native modules. | Games with many active bodies. [Compare Dusk Rally](Performance.md#compare-simulator-runs) to see the trade-off in frame time. |
| Compact | Small collision and trigger solver. PS119 blocks joints, effectors and manual simulation. | A game that needs a handful of triggers and can tolerate simpler contact responses. |

Pass `-polyPhysics2D Adaptive` on the [command line](Build.md) or set `BuildOptions.physics2D` to `PhysicsBackend2D.Adaptive`. The 3D solver is separate. Play to Lens runs gameplay in Unity, so always test physics again in a standalone build.

### Check a 2D pickup

Put a `Rigidbody2D` on the player, enable **Is Trigger** on the pickup and collect it in `OnTriggerEnter2D`. Check the body’s position at the end of each physics step. An item can already overlap the player at that point even though it was clear at the start of the step.

In the [Unity 6.7 recording](../Validation/Fixtures/sensor-timing.ndjson), a 0.5-unit box moves right from x = −1.45 at 15 units per second. It crosses a one-unit box at the origin. With a 20 ms step it enters on step 3, stays on steps 4 through 7 and exits on step 8. Both 2D solvers matched Unity’s touch state and Enter, Stay and Exit callbacks over 540 steps covering boxes, circles and polygons.

If a player crosses a thin item entirely between steps, check a cast along the path. If a callback teleports the player, check the new pose immediately and watch for Exit on the next step. For a level-wide test, [collect the stars in Adventure](Games.md#try-unity-playground).

### Keep a contact after the callback

A `Collision2D` can be reused when [reuseCollisionCallbacks](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Physics2D-reuseCollisionCallbacks.html) is enabled. Copy the fields you need during the callback. Keep the owning component’s state independent of which object receives the first message.

```csharp
Vector2 lastImpact;

void OnCollisionEnter2D(Collision2D hit)
{
    if (hit.contactCount > 0)
        lastImpact = hit.GetContact(0).point;
}
```

If you pool an object during a hit, check `Physics2D.callbacksOnDisable` and clear the gameplay state on disable. A callback can disable a collider while another callback is still running. To detect a kinematic platform touching static scenery, set the platform’s `Rigidbody2D.useFullKinematicContacts` and check the layer mask.

Both the script and native solvers run against [1,184 Unity player cases](../tests/contact-lifetime.test.mjs) for movement, glancing impacts and changes during callbacks. A separate [456-case suite](../tests/kinematic-contacts.test.mjs) compares moving surfaces and triggers. Per-object event sequences match. Delivery order between objects can differ, including 16 of 2,744 deliveries in the movement test and three moving-surface cases. These are host comparisons with a Unity 6.7 macOS player.

### Remove a collider during a hit

`Destroy` queues final removal until the end of the frame. A 2D collider stops answering queries immediately. A 3D collider stays queryable through the current frame. In either case, the callback that started the hit can still reach the other object and its sibling scripts. If only one script should award points or consume an item, put that decision in a single place. To ignore duplicate hits in the same frame, set a flag before requesting destruction.

The [receiver tests](../tests/contact-receivers.test.mjs) compare [44 callback sequences, 40 collider observations and 16 joint releases](../Validation/Fixtures/dispatch.txt) with a Unity 6.7 player. Each object has two scripts. The first receiver can disable a script, deactivate the object, or remove an object, component or collider. The tests compare both sides of each contact and check collider availability before and after the frame ends.

### Test native 2D physics

1. Enable **Include native module** and choose **Accelerated** for **2D physics**, or pass `-polyPhysics2D Accelerated`. A build without native modules reports PS462.
2. Check the signed package size. The Dusk Rally timing build occupied 1,516,941 bytes with native Box2D and 1,402,754 with script Box2D. Your other scripts and assets affect both totals.
3. In Preview, search for `Physics2D | native Box2D available`. This confirms that the module loaded. Watch for `Physics2D | script solver` during play. It gives the reason when the world switches to the script solver.
4. Compare a landing or other contact that affects the score. Record [frame intervals](Performance.md#record-a-gameplay-window) and repeat the interaction on SPECS.

The accelerated solver keeps a native world per 2D simulation. It transfers changed fixtures, joint settings and body state at the physics step. A world can switch to script execution if a shape, constraint or packet exceeds the native limits. Check [the effector trial](../Validation/simulator/effectorsteps.json) for one example with 60 native steps and 840 poses.

## Park at a checkpoint

Open **Dusk Rally** in the [Arcade starter](Arcade.md). Select **Drive** with a ray or a finger, release, then select **Brake** when the buggy reaches the gold strip. If you pass the strip, use **Reverse** to return. Both tires must touch the road and the chassis must settle before the stop counts. The controls use 3D XRI hit boxes. The tires, terrain and suspension run in a separate 2D world.

### Test the braking window

Try **Too early** at 1.84 s, then **First success** at 1.86 s. The extra physics tick brings the centre into range. **Play approach** replays the measured body and wheel transforms. Move the slider with the arrow keys to advance by a single tick. The vertical line marks the brake command. The triangle above the car marks the centre of the chassis.

Speed is the horizontal speed at the brake command. Stop offset is the final horizontal distance from the middle of strip 01, measured after 60 braking steps. A negative value means the car stopped to the left of the centre. Unity gap compares both coordinates of the chassis before rounding. All dimensions are in Unity simulation units, with one unit treated as a metre.

| First checkpoint | Scene opened from disk | Instantiated copy |
| --- | --- | --- |
| Brake commands | 91 | 91 |
| Successful stops | 32 | 32 |
| Scores and scoring steps matching Unity | 91 | 91 |
| Both tires and body within 1 mm | 242 of 242 poses | 238 of 242 poses |
| Largest tire position gap | 0.003 mm | 2.721 mm |

**Scene** opens a separate physics scene for each trial. **Clone** instantiates an inactive template then enables the copy. Unity can visit the bodies in a different order in these two cases. The exporter preserves relative creation order for saved bodies. A clone starts with fresh mass properties and joint links. These small changes can matter after contact.

The [replay recording](../Validation/rally-motion.json) comes from the translated game on the CPU host. It compares against Unity Play Mode for the [original scene](../Validation/rally-unity.json) and [instantiated course](../Validation/rally-clone-unity.json). The [Lens Studio input test](../Validation/simulator/rally-trace.json) drives past the first stop, reverses, parks at all three and pokes Reset. It uses synthetic hand input. Check real reach and performance on glasses before shipping.

### Compare a newly generated course

If you rebuild the sample with **Tools / PolySpecs / Samples**, record Unity again on that saved scene. Recreating a hierarchy can give the physics objects different local file IDs and change the order in which Unity resolves contacts. In one test, two independently generated copies disagreed on the braking zone at one step in Unity itself.

The [installed package comparison](../Validation/installed-rally.json) uses the newly generated course for both sides. Each setup matched Unity at all 91 braking times and all 484 wheel contact checks. The largest tire position gap was 0.003 mm for the loaded course and 2.721 mm for its clone. The [crane comparison](../Validation/installed-port.json) matched the guide color, first contact step and score for all 240 drops in each setup. The crate landed within 1 mm of Unity on 240 drops in the loaded course and 229 in its clone.

### Wire a wheel motor

Put a `Rigidbody2D` on the chassis and one on each wheel. Use `WheelJoint2D` on the chassis, assign the wheel body to `connectedBody` and place the anchor at the wheel centre. Point the suspension along local Y with an angle of 90°. Give each tire a circle collider. Draw the road and set the points on one `EdgeCollider2D` from the same array.

```csharp
static void DriveWheel(WheelJoint2D axle, float speed)
{
    var motor = axle.motor;
    motor.motorSpeed = speed;
    motor.maxMotorTorque = speed == 0 ? 2.35f : 1.4f;
    axle.motor = motor;
    axle.useMotor = true;
    axle.attachedRigidbody.WakeUp();
    axle.connectedBody.WakeUp();
}
```

With this layout, −440 degrees per second drives forward. A speed of zero brakes the tire. Keep the motor enabled for braking. Change both joints together. Accumulate the dwell time in `FixedUpdate` and clear the timer whenever a tire loses contact. Read `Time.fixedDeltaTime` instead of assuming that 50 Hz produces exactly 0.02 seconds. PolySpecs keeps Unity’s authored step unless the volume requests a different frequency.

### Contacts, ray depth and stepping

- `Physics2D.GetRayIntersection` intersects the XY plane of each candidate at its own Z. A tilted camera can hit a deeper collider at a different XY point. Check layer masks, the near plane and whether the ray starts inside the shape. The [depth probe](../Validation/simulator/planes.json) exercises single, buffered and array results. A 2D raycast projects directly in XY.
- `Collider2D.includeLayers` and `excludeLayers`, layer override priority, contact capture and callback layers have different jobs. A body can respond physically while reporting no callback. `Physics2D.IgnoreCollision` controls a specific pair. The [impact probe](../Validation/simulator/impact.json) checks point velocities and accumulated impulses on discrete and continuous contacts.
- For moving wheels, keep neighbouring road segments in one edge collider. When splitting the road, supply the adjacent endpoints so the contact normal at the seam has a neighbouring segment. The [suspension test](../Validation/simulator/road.json) also exercises the hinge anchor switch and round-ended capsules.
- `Physics2D.defaultPhysicsScene` and `Physics2D.Simulate` step the same portable 2D world. Use script simulation mode when your game owns the clock. The [step probe](../Validation/simulator/substep.json) covers substeps, motion limits and sleeping. For a separate world, call `Simulate` on the scene’s own `PhysicsScene2D`. Physics steps in a Lens run without the Unity job scheduler. Split very large manual steps. The runtime bounds a call to 512 substeps.
- `GetShapeHash` is useful as a change detector within one runtime. Its numeric value can differ from Unity’s. Mesh, composite and effectors can still produce different contact order, especially when several fixtures overlap.

## Compare a cast

Choose a collider in purple and a shape in mint. The solid segment ends at Unity’s centroid. The yellow mark shows its contact point and outward normal. Each grid square spans 0.5 m. Adjust height relative to the target’s centre. Each preset selects a recorded combination of origin, direction, size and rotation. The two distances below the drawing come from the same inputs.

The [cast records](https://polyspecs.dev/reports/casts.json) cover 1,080 queries from Unity 6000.2.6f2 and the portable JavaScript runtime. Both identified the same target or clear path every time. Of 720 hits, 719 distances agreed within 1 mm. Select **Largest difference** for a circle grazing a polygon corner. The gap there was 4.79 mm. Test grazing contacts if a small change in distance could let a character slip through a gate.

## Batch 3D queries

Use [RaycastCommand.ScheduleBatch](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/RaycastCommand.ScheduleBatch.html) to test several lines of sight. Allocate one result per command for the nearest hit. For multiple hits, reserve `commands.Length * maxHits` entries. Read command `i` from `i * maxHits` and stop at the first null collider. Later entries in that range can hold data from a previous frame.

```csharp
using Unity.Collections;
using UnityEngine;

public static class Sight
{
    public static int CountBlocked(Vector3[] eyes, Vector3 target, int mask)
    {
        if (eyes.Length == 0) return 0;
        var rays = new NativeArray<RaycastCommand>(eyes.Length, Allocator.TempJob);
        try
        {
            using var hits = new NativeArray<RaycastHit>(eyes.Length, Allocator.TempJob);
            var options = new QueryParameters(mask, false, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < eyes.Length; ++i)
            {
                Vector3 delta = target - eyes[i];
                rays[i] = new RaycastCommand(eyes[i], delta.normalized, options, delta.magnitude);
            }
            RaycastCommand.ScheduleBatch(rays, hits, 1, 1).Complete();
            int count = 0;
            for (int i = 0; i < hits.Length; ++i)
                if (hits[i].collider != null) ++count;
            return count;
        }
        finally
        {
            rays.Dispose();
        }
    }
}
```

The [batch recording](../Validation/simulator/batchqueries.json) also exercises sphere, capsule and box casts and the three overlap commands. Each query uses its physics scene, layer mask and trigger policy. A Lens completes the batch on the calling thread. Reuse persistent buffers in a hot loop and dispose them when the owner is destroyed. A job handle here does not imply worker threads.

## Reuse a 2D query buffer

For overlap and sweep results in Unity collections, compare the [native buffer test](../Validation/simulator/sonar.json). When debugging an empty contact list, inspect which colliders produced a pair and whether the filter kept it. See [2D contact buffers](../Validation/simulator/dredge.json) and [normal, layer and depth filters](../Validation/simulator/rivet.json).

Use the [Physics2D overlap](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Physics2D.OverlapCircle.html) overload that accepts a contact filter and an array. Allocate the array once. Only entries below the returned count belong to this query.

```csharp
readonly Collider2D[] neighbours = new Collider2D[16];

int Nearby(Vector2 point, LayerMask mask)
{
    var filter = new ContactFilter2D();
    filter.SetLayerMask(mask);
    filter.useTriggers = false;
    return Physics2D.OverlapCircle(point, 0.25f, filter, neighbours);
}
```

A full buffer can mean more objects are in range. Give it room for the busiest group in the scene. Existing scripts can also call the legacy `NonAlloc` overloads. The [Basins trial](../Validation/simulator/basin.json) exercises 47 overloads, including casts, overlaps, layer and depth filters and null buffers. These checks cover the query results. They do not measure dynamic contact or joint accuracy.

### Allocate results for one query

Use an [allocator overload](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Physics2D.Raycast.html) for an exact-length result. Add `using Unity.Collections;` and dispose the returned data before the allocator expires. Casts return `NativeArray<RaycastHit2D>`. Overlaps return `ColliderArray2D`. Copy the values you need before disposing the container.

```csharp
int CountWalls(Vector2 start, float distance, LayerMask layers)
{
    var filter = ContactFilter2D.noFilter;
    filter.SetLayerMask(layers);
    filter.useTriggers = false;
    using var hits = Physics2D.Raycast(
        start, Vector2.right, filter, distance, Allocator.Temp);
    return hits.Length;
}
```

The [query client](../Validation/Runtime/QueryTrial.cs) exercises 46 allocator forms. Unity 6000.7.1f1 rejected path zero on the allocator overloads of `PolygonCollider2D.GetPath` and `CompositeCollider2D.GetPath` in this test. For those two calls, the player reads the same points into a list. The Lens uses the allocator overload. The other 44 use matching signatures on both sides.

The [query recording](../Validation/simulator/queryarrays.json) includes result order, filtering, contacts and lifetimes. For colliders attached to a body, compare identities before relying on indices. Unity’s registration order varied between two runs. Every collider and the ordering shared by the list and allocator results must agree within each run.

### Edit a polygon

Use `SetPath` with a `ReadOnlySpan<Vector2>` to read one contour from a larger array. Keep the path in local space. To submit a group of shapes, keep the vertices and shape descriptors together and check each start index after removing a shape. See [the polygon client](../Validation/Runtime/ContoursTrial.cs) and its [1,223 measurements](../Validation/simulator/polygonpaths.json).

Prefer an authored sprite physics shape for a precise collision edge. The generated outline uses a texture alpha mask. Thin details, holes near the resolution limit and smoothing can change the resulting paths. Delaunay triangulation can give different diagonals on equal candidates. Compare the covered region and ray hits as well as vertex order.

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

With unit boxes and the default contact offset, expect about 0.985 m of horizontal travel in this setup. See [Unity’s Slide API](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rigidbody2D.Slide.html) for movement options. All 56 wall trials matched the iteration count and ended within 1 mm. Slopes, multiple obstacles, moving ground, gravity and anchoring need separate comparisons. The [Simulator test](../Validation/simulator/slides.json) also checks array and list overloads, contact filters and distance.

## Build a moving mechanism

1. Place each moving part on a separate Rigidbody2D. Start with explicit mass, a shared fixed step and one joint. Set the connected body or use an anchor in the world.
2. Try Distance, Spring, Hinge, Slider, Wheel, Fixed, Friction, Target or Relative Joint 2D. Check anchors, auto configuration, limits, motor direction, enabled collisions and break behavior. PS120 identifies a joint or connection the exporter could not represent.
3. To add an effector, enable **Used By Effector** on its Collider2D. Match the trigger and layer settings to the effect. Check a platform from both sides. For a conveyor, test a box that is already touching when you change speed. For [buoyancy](https://docs.unity3d.com/6000.7/Documentation/Manual/2d-physics/effectors/buoyancy-effector-2d-reference.html), move the object across the waterline and compare the torque.
4. Compare collision callbacks and impulses in both directions. The receiving body's [force mask](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Collider2D-forceReceiveLayers.html) and the other body's sending mask both matter. Callback filtering can change which scripts hear about a collision.
5. Use one time source. When gameplay owns the step, set `Physics2D.simulationMode` to `SimulationMode2D.Script` and call `Physics2D.Simulate` with the same interval in Unity and the Lens.

The planar module uses a modified [Box2D TypeScript port](https://github.com/lusito/box2d.ts) in the Lens script. Capsules use a rectangle and round end pieces for dynamics. Runtime shape splitting, friction changes, solver ordering and floating-point precision can alter the response. A tall stack or a group of bodies constrained to each other can amplify a small discrepancy. Profile spawning and settling separately.

For generated footprints, start with `Collider2D.GetShapes`, `CustomCollider2D` or `Collider2D.CreateMesh`. Check holes and coincident vertices on complex outlines. A matching silhouette can have a different triangle order. For automatic tiling, compare both `SpriteRenderer.size` and the collider after edits. See the [tiling replay](../Validation/simulator/tiling.json) and [editable mesh guide](Rendering.md#change-a-mesh-at-runtime).

## Use a 3D mesh surface

For a runtime mesh, call `Physics.BakeMesh(mesh.GetEntityId(), convex, options)` after setting the vertices and indices. Use the same convex flag and cooking options on the MeshCollider. A mesh edit invalidates cached variants. Reassign `sharedMesh` to update an existing collider. The [mesh comparison](../Validation/simulator/paver.json) checks cooking settings, triangle hits, interpolated values and reassignment.

Use a [TerrainCollider](Terrain.md) for an editable heightmap. Share the TerrainData with the visible tile and test the holes independently. Collision uses the source grid. A distant or large tile can show a coarser surface. Compare a ray hit with the [visible detail](Terrain.md#check-the-surface-at-a-distance) and check the navigation surface separately.

Choose a MeshCollider for a cave, a bridge with space below or a surface where the texture coordinate matters. [Assign sharedMesh](Terrain.md#rebuild-a-mesh-collider) to rebuild after edits or clear the reference to remove collision. The exporter reads the collision mesh separately from the renderer. Triangle surfaces keep an acceleration tree, winding, triangle indices and available UV sets. **Convex** uses a generated hull. A hull can fill a hollow surface and change triangle data. Use a compound of small primitives for a moving object where the gap matters.

For an editable mesh, the exporter can reuse identical source bytes when packing collision geometry. Each collider keeps its original surface when code edits a separate renderer copy. The [grid comparison](../Validation/simulator/packedgrid.json) checks 1,024-vertex grids, shared references, copy-on-access edits and ray hit triangles, normals and UVs.

- Test a front and a back hit. Check `Physics.queriesHitBackfaces`, mirrored transforms, the layer mask and the trigger setting. Cast against the exact Collider to isolate a problematic surface.
- Try `SphereCast`, `CapsuleCast` or `BoxCast` for a shape with thickness. Use an overlap check at the start. When using non-allocating overloads, read only the returned number of entries and retest with a bigger buffer if it fills.
- Use `Physics.ComputePenetration` to inspect an existing overlap. Avoid using a single deep overlap correction as the only protection against crossing a thin surface.
- Keep a collision mesh at or below 131,072 vertices and 131,072 triangles. Split larger surfaces. Invalid geometry and failed hull construction can also trigger PS121. This diagnostic means that collider falls back to bounds.
- Keep XRI targets simple where possible. A grab handle often needs a different contact volume from its visible mesh. Check both direct and distance selection with the [interaction guide](Input.md).

## Read the comparisons

The [numerical report](../Validation/physics.json) compares an isolated Unity physics scene with the offline portable runtime. The linked Simulator traces check selected paths in the Lens. They do not measure device frame rate.

| Trial | What agreed | Where to inspect further |
| --- | --- | --- |
| [Mesh queries](../Validation/simulator/surfaces.json) | 792 ray decisions, 504 hit triangles and 1,188 overlap decisions | Back faces, seams and thin surfaces |
| Penetration | All 792 yes/no decisions and 128 sphere corrections within 2 mm and 3° | 181 of 185 box corrections met both limits. The largest depth difference was 52.10 mm and the largest direction difference was 65.42°. |
| [3D sweeps](../Validation/simulator/sweeps.json) | 1,620 hit or miss decisions. Of 1,068 hits, 1,063 distances agreed within 1 mm. | 13 points differed by over 5 mm, nine normals by over 3°. |
| [2D joints](../Validation/simulator/joints.json) | 19 bodies over 100 steps, all 1,900 poses within 1 mm and 1° | Long chains, collisions between connected bodies and break timing |
| [2D effectors](../Validation/simulator/effectors.json) | 14 bodies over 60 steps, all 840 poses within 1 mm and 1° | Area, point, platform, surface and buoyancy under changing loads |

### What changes with PhysX

The [native comparison](../Validation/native-physics.json) replays the same exported scenes against Unity on an Apple silicon Mac. The [body](../Validation/simulator/rigid.json) and [joint](../Validation/simulator/hinges.json) Simulator checks cover events and outcomes separately.

| Test | Native result | Check in your project |
| --- | --- | --- |
| 40 bodies, 120 steps each | 4,800 poses within 1 mm and 1°. Worst errors were 0.018 mm and 0.0022° rounded up. | Long-running stacks, sleep transitions and motor loads. |
| Mesh correction | All 128 sphere and 185 box corrections within 2 mm and 3°. | [4,096 extra queries](../Validation/simulator/depth.json) agreed on overlap, with all 2,187 corrections within tolerance. |
| Shape sweeps | 1,620 decisions matched. Of 1,068 hits, 1,067 distances agreed within 1 mm. A capsule differed by 1.09 mm. | In [9,216 more casts](../Validation/simulator/volume.json), one extra hit appeared on a corner. Of 5,651 hits, 5,642 agreed on the triangle. |

These are short, controlled comparisons. A different timing sequence can change collision order, joint breakage and scoring.

### Match a desktop player

Two simultaneous contacts can resolve in a different order after a reload. Start with a saved scene and check [the registration counts](Build.md#check-the-saved-scene-order). The default exporter uses the saved identities without building a desktop player. In the 54-scene comparison, this recovered all 1,134 registrations.

If a build processor creates or replaces components, compare with the exact data Unity puts in the desktop player.

1. Save the scene. Use the same fixed timestep, gravity, initial velocities and solver iterations as the reference game.
2. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game**. Under **Scenes and code**, enable [Unity build callbacks](Build.md#use-unity-build-callbacks). This runs the project’s desktop build processors.
3. Build again and check `playerPrepared` and `playerRankedPhysics` in the report. The count covers matched physics components, including 3D components. Check PS350 before relying on the ordering.
4. Compare the first impact, impulses and result of the interaction on both solvers. A small difference can decide which edge a body lands on.

The exporter uses component order for 2D bodies, joints and compound collider pieces. Scene roots use their serialized Transform order when the solver registers attached shapes. Runtime-created objects keep their creation order. If part of a scene cannot be matched, the exporter keeps that scene’s default 2D order. This option cannot make different timestep histories or different starting states equivalent.

### Inspect the 2D measurements

Choose a scene and move the slider to a recorded step. **Player error** compares each solver with five loads of the Unity macOS player. **Unity variation** compares repeated loads inside Unity, separately for the player and Editor. Each bar shows the largest difference at that step, across all moving bodies. The scale adjusts to the data. The dashed line marks the limit when it fits on the chart.

For example, select `CircleCollider2D` and step 100. The largest position error against the player is 8.63 mm. Switch to **Unity variation**. The five player loads agree, while the Editor positions differ by as much as 25.03 mm.

[Download the pose comparisons](../Validation/planar-player.json) or [inspect the signed Simulator runs](../Validation/planar-simulator.json). The latter cover 24 scenes with the original scripts in three groups of eight. All three groups averaged at least 30 fps. Within the groups, 15 of 24 scenes met the average and none met the 33.3 ms p95 target.

### What happened on Unity’s own examples

The [94-scene study](../Validation/mechanisms.json) uses the OldPhysics2D folder in [PhysicsExamples2D](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a). It separates execution from numerical agreement.

- **Execution.** Both solvers ran the 48 original scripts for 120 updates per scene on the Mac. The Simulator switched through 12 signed builds with 60 updates per scene and 9,704 native physics steps. These runs check for exceptions and invalid motion, plus selected meshes and controls. They exclude the upstream visual assets, audio and project settings. [Inspect the frame intervals](Performance.md#compare-simulator-runs).
- **Saved scenes.** A [direct export](../Validation/scene-order.json) ranked 1,134 physics components across 54 scenes using saved identities. The [native](../Validation/simulator/bodies-native.json) and [script](../Validation/simulator/bodies-script.json) Lenses each ran 100 steps of 20 ms per scene. Each matched all 19,305 sampled poses against five loads in the macOS player within 1 cm and 1°. The observer advances the physics clock explicitly and excludes graphics and gameplay scripts. Use the game replays for timing.
- **Desktop player.** The [Unity 6.7 macOS player comparison](../Validation/planar-player.json) loads 54 data-only scenes five times each. PolySpecs reads the same player’s registration tables and matches 454 bodies, 522 colliders and 158 joints. Each solver matched all **19,305** moving-body pose comparisons within 1 cm and 1°. The largest errors were 8.72 mm and 0.771° or less. This checks the physics state on the Mac. It excludes gameplay scripts, rendering and headset timing.
- **Editor preview.** With scripts disabled, 54 scenes contain active dynamic bodies. Both solvers matched all 351 first steps within 1 cm and 1°. We compared step one and each tenth step through step 100. In the first Unity capture, both solvers matched 3,847 of 3,861 sampled poses and all poses in 52 scenes.
- **Editor repeatability.** Both solvers matched every sample across five Editor captures in 51 of 54 scenes. The three scenes below also vary between Editor loads. The [release benchmark](Benchmark.md) uses this five-capture check and keeps it open.

| Scene | Passes against five captures per solver | Largest spread between Unity captures |
| --- | --- | --- |
| `CircleCollider2D` | 3 of 5 | 25.03 mm and 2.42° |
| `HingeJoint2D_Limits` | 0 of 5 | 162.05 mm and 62.35° |
| `RelativeJoint2D_AngularOffset` | 0 of 5 | 1.99 m and 164.84° |

The comparisons count every miss, including cases where Unity itself varied. For outcomes that decide a win or collision, compare contact events and scores as well as poses. See the [scene report](../Validation/mechanisms.json) for all five runs and the reparenting control.

See [validation](../Validation/README.md) for project and version details. Report a reproduction with the timestep, body and collider settings, first unexpected contact and a minimal scene you can share.
