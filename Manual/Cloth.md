# Cloth simulation

Use Unity’s [Cloth component](https://docs.unity3d.com/6000.7/Documentation/Manual/class-Cloth.html) for a hanging flag, a cape or fabric attached to an animated rig. A standalone Lens runs NVIDIA NvCloth locally. PolySpecs exports the physical mesh, skin weights and constraints, then updates the render positions and normals each frame. The native library is included only when the scene needs it.

## Play Wind Chimes

Open **Assets / PolySpecs Arcade / Wind Chimes / Wind Chimes.unity** in [PolySpecs Arcade](Arcade.md). For a fresh copy choose **Tools / PolySpecs / Samples / Wind Chimes**.

1. Press **Left** with a pinch or index finger. Wait for the bead on the ribbon to stay in the gold ring until the first note plays.
2. Press **Right**, then wait for the second note. Choose **Calm** to let gravity swing the bead into the middle.
3. Choose **Reset** to clear the tune. Press **Right** first to see the tip enter a ring without scoring.

Use Unity Play Mode or the Lens Studio Simulator. When the Preview panel says **Layout only**, the ribbon is stationary. The [game script](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/WindChimes.cs) reads a particle from `Cloth.vertices` and checks its position against the current ring for 260 ms. Five pinned particles hold the top edge.

Unity 6000.2.6f2 restores `stiffnessFrequency` to 10 Hz when the scene loads. If you customize it, set it at runtime in `Start`. This sample uses 240 Hz for both solver and stiffness frequencies. Test both after reopening the scene because they affect how quickly a swing settles.

## Make a hanging sheet

1. Start with a triangulated grid on a **Skinned Mesh Renderer**. Try 13 columns by 11 rows with 7 cm between vertices. Use a two-sided material if the player can see the back.
2. Add **Cloth** in Unity. In **Edit Constraints**, set **Max Distance** to zero along the top edge. Allow the other vertices to move up to 0.95 m from their skinned positions. Turn on **Use Gravity**.
3. To test contact, place a **Capsule Collider** just behind the sheet. Set its radius to 0.083 m and height to 0.39 m. Assign it to the Cloth component’s **Capsule Colliders** list. Move it through the sheet in Play Mode. Cloth responds to the listed shapes without pushing the rigid bodies back.
4. Open **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and enable **Include native module**. [Build the Lens](Build.md) and open it in the Simulator. Check that the top edge follows the rig and the lower edge swings free.

[Play to Lens](Player.md) previews the skin pose. Use the standalone build to check deformation and to measure the cost of the solver on SPECS.

## Change the motion from C#

Attach this script to the sheet. Call `MoveTo` after a reset to avoid carrying momentum from the previous position.

```csharp
using UnityEngine;

[RequireComponent(typeof(Cloth))]
public sealed class Flag : MonoBehaviour
{
    Cloth fabric;

    void Awake()
    {
        fabric = GetComponent<Cloth>();
        fabric.externalAcceleration = new Vector3(1f, 0f, 3.5f);
        fabric.damping = 0.11f;
    }

    public void MoveTo(Vector3 position)
    {
        transform.position = position;
        fabric.ClearTransformMotion();
    }

    public void SetTravel(int particle, float metres)
    {
        var limits = fabric.coefficients;
        limits[particle].maxDistance = Mathf.Max(0f, metres);
        fabric.coefficients = limits;
    }
}
```

Use the physical vertex index. UV seams can create several render vertices for one particle. Read `coefficients` once, edit the returned array and assign it back. Avoid reading `vertices` or `normals` every frame unless the game needs those arrays.

To switch between simulation and skinning over time, call `fabric.SetEnabledFading(false, 0.25f)`. Pass `true` to bring simulation back. The [Unity API reference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Cloth.html) lists the component’s members.

## Compare the meshes

Each replay uses the same 143 physical vertices over 110 frames. Choose **Unity** for the Metal player capture or **Lens** for the mesh read back from Lens Studio. Use **Orbit** to inspect depth. Playback runs at one-third speed.

**Distance** colours each triangle by the average gap at its corners. The ring marks the vertex with the largest gap in that frame. **Jump to peak** selects the largest gap across the chosen recording. Both views use the actual positions. The colour scale changes with the sheet.

At 50 Hz the largest difference was about 0.2572 mm on the vertical capsule at frame 55. The Simulator observer packs each coordinate into 16 bits, which can account for up to 0.0265 mm of position error.

| Simulation clock | Largest position gap | Largest normal angle | Signed size |
| --- | ---: | ---: | ---: |
| [30 Hz](../Validation/simulator/cloth-30.json) | 2.9295 mm | 2.335° | 703,207 B |
| [50 Hz](../Validation/simulator/cloth-50.json) | 0.2573 mm | 0.146° | 703,177 B |
| [60 Hz](../Validation/simulator/cloth-60.json) | 0.0663 mm | 0.032° | 703,156 B |
| [90 Hz](../Validation/simulator/cloth-90.json) | 0.0471 mm | 0.031° | 703,159 B |

The table rounds peaks up. Each run includes wind, a vertical capsule, two rotating capsules, a tapered pair of spheres, gravity and a motion limit with collision mass scaling. These clock settings control the simulation step. Measure sustained frame rate separately on the glasses.

A separate [component check](../Validation/simulator/cloth-api.json) compares 490 values and 15,730 positions during edits, fades, duplication and resets. See [how to run the checks](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-cloth-checks).

## Limits and diagnostics

- Start with an authored Cloth component and a fixed mesh. Keep blend shapes on a separate renderer. Replacing the topology or adding Cloth to an arbitrary mesh during play is outside this workflow.
- Use 3 to 16,384 physical vertices per mesh. The native world supports up to 64 cloth instances and 32,768 particles in total. Keep the rig and root bone in the same scene. Remove isolated vertices and collapsed triangles.
- A cloth can reference up to 32 collision spheres. A capsule or tapered pair uses two. A single sphere uses one. Set up self-collision particles explicitly. With inter-cloth collision enabled, an empty selection can involve the full mesh.
- Test tightly overlapping layers, negative surface offsets, scaled rigs and seam-heavy skins separately. Close layers and negative offsets produced differences of several centimetres in additional tests. Random acceleration can follow a different sequence than Unity’s.
- **PS357** asks for the native module. **PS358** identifies an unsupported mesh, constraint or collision setup. **PS359** means the live view shows the skin pose. See [scene analysis](Build.md#analyze-the-scene) and [physics settings](Physics.md).
