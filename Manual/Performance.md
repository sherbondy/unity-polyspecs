# Profile a Lens and tune mesh detail

Start with a scene you can play twice in the same way. Record the number of delivered frames, the time inside the bridge, and the most expensive named operation. Change one setting and run the same actions again.

## Read the frame meter

1. Open [Updraft](https://polyspecs.dev/samples/updraft/) from the [starter](Arcade.md). Open **Tools / PolySpecs / Build and Preview** and select **Standalone game**.
2. Enable **Profile frames**. Leave **Draw gizmos** off for the first comparison. Build into a fresh folder and open the generated project in Lens Studio.
3. Let the scene settle. Watch the display at idle and during a flight. Search the Preview log for `Frame meter`. In Updraft, the named sample `Updraft.Flight` includes the movement and landing calculations.
4. Repeat the same route on SPECS. Compare the runs separately. A desktop Preview uses the Mac’s CPU and graphics stack.
5. Disable both development options before packaging. Build again and check the final signed size. The same options are available as [profileFrames](https://polyspecs.dev/api/buildoptions/#profileFrames), [drawGizmos](https://polyspecs.dev/api/buildoptions/#drawGizmos), `-polyProfileFrames true` and `-polyDrawGizmos true`.

| Reading | What it measures | How to use it |
| --- | --- | --- |
| fps | Frames processed per second over the reporting window | Look for a repeatable drop when an interaction starts |
| ms tick | Average elapsed bridge time, including scene synchronization | Compare equivalent runs on the same host |
| ms peak | Longest measured tick in that window | Check scene creation, texture uploads and the first interaction |
| Steps peak | Highest interpreter work count recorded for a tick | Look for script loops and bursts of callbacks |
| Named samples | Call count and total elapsed time for the four largest labels in the logged window | Nested samples include their children. Adding them can count work twice |

The meter updates about once a second. It logs the first window and then every fifth window. GPU rendering, display presentation and time spent outside the bridge remain unmeasured. A low tick time with a low frame rate is a reason to check render cost, the preview host and tracking separately.

## Instrument one operation

Use a stable label and open a scope only around the work you want to inspect. Updraft stores its marker on the class so that a frame does not allocate a new name.

```csharp
using Unity.Profiling;

static readonly ProfilerMarker flightTick = new ProfilerMarker("Updraft.Flight");

// Inside Update, after computing dt
if (flying)
{
    using (flightTick.Auto())
        Flight(dt);
}
```

The [marker binding](https://polyspecs.dev/bindings/unity-profiling/) implements scope lifetimes, including [Auto](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Unity.Profiling.ProfilerMarker.Auto.html). The [Profiler binding](https://polyspecs.dev/bindings/unityengine-profiling/) also handles explicit begin and end pairs. Keep the scopes within one frame. The meter tracks up to 64 levels of nesting and 63 individual labels per reporting window. Additional labels share an Other entry. Simply leaving the marker in the game does not enable frame timing in a release export.

For a script-controlled overlay, use [FrameTimingManager](https://polyspecs.dev/bindings/unityengine/#type-frametimingmanager). Calling `CaptureFrameTimings` schedules a record at the end of the tick. Read it on a later tick using [GetLatestTimings](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/FrameTimingManager.GetLatestTimings.html). Repeated captures in one tick produce one record. The buffer holds the latest 32, newest first. The CPU time fields cover the delivered interval and the measured bridge interval. Time stamps are relative to the current scene and use nanoseconds. GPU, present-wait and render-thread fields are zero. Importing these timing APIs can enable measurement without the on-screen meter.

### Record a custom marker

Use [ProfilerRecorder](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Unity.Profiling.ProfilerRecorder.html) to read the duration of a named operation from C#. Keep the marker alive, start the recorder before the work and dispose it on disable.

```csharp
using Unity.Profiling;
using UnityEngine;

public sealed class MeasurePath : MonoBehaviour
{
    static readonly ProfilerMarker Step = new ProfilerMarker("Game.Path");
    ProfilerRecorder samples;

    void OnEnable() => samples = ProfilerRecorder.StartNew(Step, 60);
    void OnDisable() => samples.Dispose();

    void Update()
    {
        using (Step.Auto())
        {
            // Run one path update.
        }
    }

    public double LastMilliseconds =>
        samples.Valid && samples.Count > 0 ? samples.LastValue / 1e6 : 0;
}
```

Recorders measure CPU markers on the Lens script thread. The [recorder test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/MeterTrial.cs) checks marker lookup, collected samples, capacity and wrap-around. A zero GPU time does not establish that the GPU is idle. Check rendering cost and memory on the device. Unity omits calls guarded by `ENABLE_PROFILER` in builds without that symbol.

## Profile a grid search

Put a marker around the search that chooses a move. Measure the first hint after loading a level, then make a move and measure again. Include a nearly full board so you exercise the expensive path.

Use ordinary C# with `Vector2Int`, `Vector3Int`, `RectInt` and typed lists. PolySpecs emits direct operations for common integer coordinate calculations in compiled loops. Existing scripts use these automatically.

The [grid trial](../Validation/simulator/coordinate.json) compares 60 values with Unity and checks 3,974 conditions, including negative extents, integer overflow and copies edited through `ref`. For a board game, also verify the selected cell, the move count and the resulting score on your own levels.

## Change detail with distance

Open **Updraft / Balloon / Envelope**. The [LODGroup](https://polyspecs.dev/bindings/unityengine/#type-lodgroup) lists a detailed striped mesh and a smaller distant one. The visible renderer changes when the balloon occupies a smaller share of the view. Try the [interactive flight](Controls.md#fly-updraft) and watch **Balloon** change from LOD 0 to LOD 1.

![The last delivery in Unity. The distant balloon has switched to its smaller mesh above the center dock.](../docs/public/images/updraft-win.png)

- Use [SetLODs](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/LODGroup.SetLODs.html) to assign renderers in descending height order. Keep each renderer inside the exported hierarchy, with one owner group. Up to eight levels are available.
- The group uses its local reference point, size and largest world scale. Perspective cameras use distance and field of view. Orthographic cameras use the visible height. The physical view and secondary cameras can select different renderers in the same frame.
- Adjust `QualitySettings.lodBias` to shift thresholds. Increase `maximumLODLevel` to skip the most detailed meshes. Use `ForceLOD(-1)` to return to automatic selection after inspecting a particular mesh.
- Changing levels changes visibility. Scripts, animation and physics continue running, and the build still includes all referenced meshes. Measure the signed package again if you add levels.
- [PS185](https://polyspecs.dev/diagnostics/#PS185) identifies a missing or shared renderer. [PS186](https://polyspecs.dev/diagnostics/#PS186) flags shader cross-fades and automatic billboard rotation. Transitions switch directly in the Lens.

The [detail comparison](../Validation/simulator/detail.json) checks 12 pixels against Unity across distance, field of view, orthographic size, forced levels and quality changes. Its offscreen surface also changes from 1,024 pixels to 640 and back.

## Pick a quality tier

[QualitySettings](https://polyspecs.dev/bindings/unityengine/#type-qualitysettings) reads the exported project’s names, active level and per-level pipeline references. Changing the level updates game-local values and sends a level-change event. Use [Unity’s SetQualityLevel reference](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/QualitySettings.SetQualityLevel.html) to check the source API.

**Settings with a rendering effect** include LOD bias, maximum level and the selected URP render scale for a game screen. The screen scale is limited to 0.1–1 of its base resolution. The Lens uses its own physical camera and display settings.

**Settings a script can inspect** include configured shadow options, anti-aliasing, mip limits, streaming preferences and vSync. Reading and assigning those settings preserves branching and game-local state. The bridge cannot change the headset’s display refresh, install a Unity pipeline renderer or create a matching GPU feature just by setting a property.

## Inspect a collider or ray

Select **Heading** in the Unity Hierarchy. Enable **Draw gizmos** before exporting. Its `OnDrawGizmosSelected` callback draws the dial area. Repeat with **Lift** selected and compare the straight guide. Selection is captured when you export. An ordinary `OnDrawGizmos` callback runs without that selection requirement.

The [drawing bindings](https://polyspecs.dev/bindings/unityengine/#type-gizmos) cover transformed lines, rays, frusta, boxes, spheres, strips, line lists and [meshes](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Gizmos.DrawMesh.html). `Debug.DrawLine` and `DrawRay` support timed strokes and depth testing. A batch is bounded at 4,096 strokes or 4,096 solid triangles. Reduce debug geometry when Preview reports truncation. Gizmos are visible in the exported view while this option is enabled.

## Understand the host

The [host trial](../Validation/simulator/profile.json) compares 61 Unity settings, then checks timing, logging, focus, callback ordering and quit vetoes. The standalone host gives scripts a compatibility profile.

- [Application.platform](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Application-platform.html) reports `EmbeddedLinuxArm64` as a compatibility value. A Lens has no Unity SPECS player target. Use [SystemInfo](https://polyspecs.dev/bindings/unityengine/#type-systeminfo) to branch on exposed capabilities. Hardware-specific counters and identifiers can be unavailable.
- `Application.temporaryCachePath` maps to a session-local cache. [Persistent storage](Interop.md) is separate. A build cannot address arbitrary paths on the glasses.
- Log callbacks run inline with recursion protection. A quit request may be vetoed. An accepted request shuts down the bridge simulation and sends a quit message. The OS controls Lens dismissal.

[Eight original sample scripts](../Validation/simulator/tiers.json) exercise tier selection, camera culling, sort order, LOD, debug drawing and camera controls. They come from Boat Attack, Gamekit3D, Megacity Metro, 2D Tech Demos, Physics Examples 2D and the TextMesh Pro example bundled with the PICO spatial samples. This last case tests the bundled camera script. The PICO platform services are outside that test.
