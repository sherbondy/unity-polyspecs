# Physics Core 2D

Run a pinball game from Unity’s [Physics Examples](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a) in a standalone Lens. You can also create a world in C# and step it yourself.

Use this guide for `Unity.U2D.Physics`. For projects with `Rigidbody2D`, `Collider2D` and `Physics2D`, see [2D solvers](Physics.md#inspect-the-2d-measurements). The two systems have separate bodies, contacts and simulation clocks.

## Play Workshop

1. Open the [Workshop project](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a/Workshop) in Unity **6000.7.1f1**. [Install the bridge](Install.md). Open **Assets / Workshop.unity** and leave its build scene list intact.
2. In Play Mode choose **Joints** and **Pinball**. Hold the **Flippers** button, release it and watch the next ball come into play. Stop Play Mode.
3. In **Tools / PolySpecs / Build and Preview** choose **Standalone game**. Enable **Game view on screen**. Set **Screen aspect** to `1.777778` and **Texture limit** to **1024**.
4. Choose **Adaptive** under **Screen controls** and enter `Space` in **Screen keys**. Workshop reads `Keyboard.current` on every update. **Pointer Only** disables the virtual keyboard and can cause a null reference as soon as the game starts.
5. Enable **Include build scenes**. The first scene contains the selection menu. Choosing an example loads a separate scene. If you want Pinball on launch, set **Start Scene** on the Workshop Manager to `Pinball` before export.
6. Set **Screen distance (m)** to `0.5`, keep **Screen width (m)** at `0` and enable [Screen poke](Panels.md#put-the-panel-within-reach). Run **Analyze**, review the UI and material warnings, then **Build SPK**.
7. Open the generated project in Lens Studio. Choose **Run Simulator**. The regular Preview panel cannot load the native physics module. Hold **Flippers** to raise both paddles and release to lower them.
8. On SPECS, use **Preview Lens**. Aim at **Flippers** with your right hand, pinch and hold, then release. Repeat by touching the panel with your index fingertip. Move off the button and check that the paddles come down.

The signed comparison sends a pointer to the original UI Toolkit control. The game reads its normal button state. The test uses fixed 1/60-second game updates. The measured frame intervals below are elapsed time in the Simulator.

## Compare Pinball

[Unity player](../Validation/workshop.json) · [Simulator](../Validation/simulator/pinball.json) · [Pointer input](../Validation/Interop/ArcTrace.js)

Six presses span 320 frames. The contact count and held state agree on every frame. Of 2,699 body poses, 2,042 match exactly. The largest difference is 0.00197 mm in position and 0.000181° in rotation, using one metre per world unit. Frame 182 introduces the second ball. Positions and directions come from physics data. The comparison does not score shader appearance.

## Step a world from C#

A [PhysicsWorld](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Unity.U2D.Physics.PhysicsWorld.html) owns bodies, shapes and joints. To inspect the simulation without a camera or input, attach this component to an empty GameObject. The disc should move about one world unit to the right in 30 steps.

```csharp
using UnityEngine;
using Unity.U2D.Physics;

public class DiscTest : MonoBehaviour
{
    void Start()
    {
        var world = PhysicsWorld.Create(new PhysicsWorldDefinition(false)
        {
            gravity = Vector2.zero,
            simulationType = PhysicsWorld.SimulationType.Script
        });
        try
        {
            var disc = world.CreateBody(new PhysicsBodyDefinition(false)
            {
                type = PhysicsBody.BodyType.Dynamic,
                linearVelocity = new Vector2(2f, 0f)
            });
            disc.CreateShape(CircleGeometry.Create(0.1f), new PhysicsShapeDefinition(false));
            for (int i = 0; i < 30; i++)
                world.Simulate(1f / 60f);

            Debug.Log(disc.position.x);
        }
        finally
        {
            world.Destroy();
        }
    }
}
```

- The `false` constructors use engine defaults. Project defaults can change gravity, collision filters and timing. The exporter reads both sets of defaults from Unity.
- For automatic stepping choose a fixed or per-frame simulation mode. Call `Simulate` yourself for a script-driven world. A second step in a frame changes the trajectory.
- To move a visual, set `transformWriteMode` to `PhysicsWorld.TransformWriteMode.Fast2D` and assign `disc.transformObject` to its Transform. Keep the world alive through gameplay. Destroy it when the scene releases it.
- Treat event and query views as borrowed data. Read them before the next simulation or structural change. Copy the values you need later. Check `isValid` on retained handles. Defer changes to a locked world until after the callback.

## What gets packaged

Calling the managed Physics Core API brings in its C# implementation and a native module for the Simulator and SPECS. The module uses Box2D 3 with changes for Unity contact filtering and joints, and Clipper2 for polygon operations. The signed package includes the relevant license notices. You can use the module with the Unity physics component scripts in Workshop or the direct API in [Sandbox](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a/Sandbox).

The [Core comparison](../Validation/simulator/core2d.json) runs [247 checks](../Validation/Runtime/CoreTrial.cs) against [3,485 player measurements](../Validation/physics-core.json). It exercises geometry, composition, joints, body sweeps, contact callbacks, snapshots, fluid forces, character movement, transform writes and debug drawing. All recorded values agree within 0.00001. [Look up a Physics Core method](https://polyspecs.dev/engine/?module=PhysicsCore2D) to see which declarations these and other tests actually exercised.

## Choose a test scene

| Signed Lens | Size | Mean fps | 95th percentile | Over 33.33 ms |
| --- | ---: | ---: | ---: | ---: |
| [Pinball](../Validation/simulator/pinball.json) | 5.07 MB | 56.30 | 19.09 ms | 2 of 319 |
| [Workshop menu](../Validation/simulator/workshop2d.json) | 5.07 MB | 33.08 | 73.72 ms | 85 of 673 |
| [Sandbox](../Validation/simulator/sandbox2d.json) | 3.99 MB | 38.83 | 47.29 ms | 81 of 570 |
| [NeonShooter](../Validation/simulator/shooter.json) | 15.21 MB | 10.93 | 123.39 ms | 380 of 380 |

These development Lenses include instrumentation. The Simulator used a 60 fps ceiling for the timing run. The exported project defaults to 30 fps. Menu timings include transitions. Each run is under a minute.

The [Workshop run](../Validation/simulator/workshop2d.json) checks 34 choices and 33 transitions against the [player’s object counts](../Validation/workshop-route.json). It checks scene activation and cleanup after ten updates. It does not play each example to completion.

In **Assets / Sandbox.unity**, choose **Shapes** and **Arch**, then change examples. [Sandbox](../Validation/simulator/sandbox2d.json) selects components by stored type name. The bridge follows assembly-qualified names available during export. If your game constructs type names at runtime, keep a typed reference to each possible component in linked code and test every choice.

The [Sandbox comparison](../Validation/sandbox-route.json) covers 48 examples on the development Mac, excluding 18 stress tests. The signed run selects 36 examples with at most 150 total bodies, shapes and joints in the reference. It compares 144 counts and 184 poses after ten simulation steps. Differences above 0.0001 in a sampled position or rotation component fail the check.

## Know the limits

- The bridge caps live physics objects at 32,768 across all worlds. This is a safety limit. A complex scene can run out of frame time much earlier. Test the busiest part of the game with [frame intervals](Performance.md).
- Contact ordering, overlapping surfaces, nearly parallel casts and very thin geometry can change the outcome. Compare the first different step with the [player recording](../Validation/Runtime/CoreCapture.cs). Check body creation order, filters and the timestep first.
- The [NeonShooter comparison](../Validation/simulator/shooter.json) uses **Assets / Shooter.unity**, a 4:3 game screen and the original game code. **Exclude URP features** contains `Unity.U2D.RadianceCascades.RadianceCascades2DGIFeature`. The [reference player](../Validation/neon-shooter.json) also runs without that lighting pass. The game reaches 1,800 points. It still misses the 30 fps target. Global illumination, bloom, fine particle detail and HUD appearance need separate visual checks.
- These are Simulator results. Confirm input, drawing, memory use and sustained frame times on glasses before choosing a scene for a device demo.
