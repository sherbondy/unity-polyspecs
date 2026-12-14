# Test an existing XRI rig

Start with the rig and input actions your project already uses. Test one interaction at a time. PolySpecs can translate selected XR Interaction Toolkit components in place. A rig that also expects controllers, a particular OpenXR runtime or vendor services may still need input changes.

For an unresponsive rig, check [input actions, fallback devices and interactors](Input.md). Compare [nine ray paths](Input.md#inspect-a-ray) before changing control points or editing the original prefab.

For a dial, slider or keyed socket, [test a custom XRI control](Controls.md). Try the two-hand replay and then repeat it with the same scene in Unity. For the [Updraft sample](/samples/updraft/), compare the visual position, selected stop and active interactor separately.

## Establish a baseline

1. In a separate Unity project, [install the SDK](Install.md) and use Package Manager to import **Starter Assets** from XR Interaction Toolkit 3.7.0. Install any sample dependencies shown by Unity.
2. Open the included demo scene and verify the controls in Unity. Count active XR Origins, interaction managers and event systems. Resolve duplicates before adding any more input components.
3. Exit Play Mode. In **Tools / PolySpecs / Build and Preview**, select **Standalone game**. Run **Analyze**. Start with errors, then group warnings by code. A repeated unsupported component may account for dozens of entries.
4. Preserve the existing rig for the first export. Use **Add hand rig** on new scenes that need a provider. Installing a second set of interactors over an existing rig can make two sources compete for one selection.
5. In Lens Studio, inspect the Preview log and test one hand at a time. A successful startup only confirms that the Lens initialized. Verify the object, the callback and the visual state on every interaction.

![The hand and interactor controls in PolySpecs Hand Lab. Use the included rig as a reference when inspecting a different project.](../docs/public/images/unity-hand-lab.png)

## Run four small acceptance tests

| Original XRI sample | Action | What the simulator verified |
| --- | --- | --- |
| Starter Assets | Aim at the dynamic attach torus, pinch, move diagonally and release | One selector, movement, affordance transitions and changes to material properties. [Trace](/reports/xr-start-input.json) |
| Hands Interaction Demo | Pause the tutorial and drag its timeline | The sample’s slider, time label and seek to 70 percent. [Trace](/reports/xr-hands-input.json) |
| World Space UI | Use an index tip, drag a slider and select a dropdown item | Poke acquisition, value changes and dropdown selection. A far selection also disables a world panel and releases its collider, hover and selector. [Trace](/reports/xr-ui-input.json) |
| Spatial Keyboard | Focus the field by ray and alternate hands on the keys | Eleven pokes, modifiers, insertion, deletion, clear and submit. [Trace](/reports/xr-keys-input.json) |

Each trace adds a simulator-only input driver to a separate build. It supplies poses and checks the result through the exported scene. The [unassisted launches](/validation/#original-unity-projects) run without this driver. The original project files and tutorial media are separate Unity downloads.

## Follow one interaction

**Far selection**. Check the hand ray origin against the index and thumb, then watch the reticle as it crosses the target. Verify the physics mask and XRI interaction layers. A pinch should acquire exactly one target. Move the hand sideways and then release it. Releasing away from the original collider should end the grab.

**Direct touch**. Bring the index tip toward a button from the front. Check hover, press, retreat and exit. Keep the finger inside the button for several frames and confirm a single click. Test off-axis approaches, withdrawing behind a panel and tracking loss. See [Poke and Unity UI](UI.md) for the UI Interaction setting and XRI poke filter.

**Affordances**. Compare the value on the material property block with the rendered color or scale. A custom property can animate successfully while the current shader ignores it. PS433 identifies that case. Check the [six-state feedback trace](/reports/responses.json) and the [hand highlight test](/reports/highlights.json).

**Tracking loss**. In [Hand Lab](Hands.md), switch between bones and meshes, spread the fingers, close both hands and roll the wrists. Move a hand out of view during a pinch. It should release its selection and hide on loss. Returning an open hand should never invent a press.

## Check the wrist fade

Choose **PolySpecs/Hand Highlights** for a mesh with a linear finger mask. Red holds a bit for each digit, starting at one for the thumb. Green controls highlight strength. Give the index a bright `_FingerColor_1`, leave the other digit colors at zero alpha, then pinch. Only the index region should light up. A separate **Depth Mask** can hide geometry behind the hand.

Set `_NoiseStrength` to zero first. Keep `_FadeSize` at zero for a full silhouette or use a positive width for a soft wrist. In local mesh coordinates, divide the position by `_FadeScale` before measuring distance to `_FadeCenter`. Inside `_FadeStart`, the palm retains its opacity. Over the next `_FadeSize` units the edge fades out. Keep scale components away from zero. Move and rotate the hand to check that the transition travels with the mesh. Increase `_NoiseStrength` for a grainier boundary and adjust `_NoiseScale` to change its frequency.

```csharp
var feedback = new MaterialPropertyBlock();
hand.GetPropertyBlock(feedback);
feedback.SetColor("_FingerColor_1", new Color(.2f, .9f, .6f, 1f));
feedback.SetFloat("_FadeSize", .065f);
feedback.SetFloat("_NoiseStrength", .25f);
hand.SetPropertyBlock(feedback);
```

Here `hand` is the visible renderer. When the same renderer has a separate depth slot, use the indexed block overload for the visible slot. A depth-only pass still occludes through a soft color edge.

Two independent Simulator tests compare 2,048 positions each against Unity over both black and blue backgrounds. One uses the [package shader](/reports/wrist.json), the other a local copy of the [XRI Hands Interaction Demo material](/reports/xr-wrist.json). Each uses linear transparency, a white test surface and two falloffs, including a shifted center, new axis scale and grain. The greatest measured difference was one level out of 255. This checks the shader on flat geometry. Follow the tracking-loss and wrist-roll tests above to evaluate an actual hand.

## Movement and comfort

Use the XR Origin to move through the virtual world. The physical hands, head pose, pointers and body collider need to stay in the same virtual frame. A second camera offset or hand-root correction can double the motion.

- **Teleportation** supports areas, anchors, queued requests, delay and selected orientation rules. Assign the destination transform on each [Unity teleportation anchor](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/teleportation-anchor.html). For a hand ray, check the resulting heading. Custom volume filters may fall back to the farthest active anchor. [Teleport trace](/reports/travel.json)
- **Continuous and snap movement** use mapped inputs and the portable body transformer. A [continuous move provider](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/continuous-move-provider.html) still needs movement input. Adapt controller-only stick bindings before testing on glasses.
- **Grab movement, climbing, gravity and jump** share the virtual body. Verify cancellation when a tracked hand disappears. Inspect slopes, capsule sweeps, steps and head height near a doorway. [Movement trace](/reports/motion.json) and [capsule trace](/reports/capsules.json)

A simulator cannot judge comfort or physical safety. For a first device session, keep the wearer stationary in a clear area. Start with teleportation. Verify scale and turning in a short session before using continuous motion. Check custom comfort masks, controller haptics, gaze, controller stabilizers and unsupported interaction filters separately.

### Control a vignette

Use XRI’s [Tunneling Vignette Controller](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/tunneling-vignette-controller.html) on the camera rig. Assign a locomotion provider and enable its entry. Keep **Override Default Parameters** off to use the controller settings. For a different aperture during continuous movement, turn on the override for that entry.

To trigger the same effect during a scripted move, attach this component and assign the controller in the Inspector. Wire **Begin** and **End** to your travel events. Keep the same provider object for the entire move.

```csharp
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;

public sealed class TravelMask : MonoBehaviour, ITunnelingVignetteProvider
{
    public TunnelingVignetteController controller;
    public VignetteParameters settings = new VignetteParameters
    {
        apertureSize = 0.6f,
        featheringEffect = 0.18f,
        easeInTime = 0.12f,
        easeOutDelayTime = 0.05f,
        easeOutTime = 0.2f
    };

    public VignetteParameters vignetteParameters => settings;
    public void Begin() => controller.BeginTunnelingVignette(this);
    public void End() => controller.EndTunnelingVignette(this);
}
```

The narrowest active opening wins. Change the blend color during the effect to check that the edge updates. Set `Time.timeScale` to zero during a fade and watch `controller.currentParameters.apertureSize`. The controller uses [elapsed time](https://docs.unity3d.com/6000.0/Documentation/Manual/time-handling-variations.html), so the fade continues. Set `easeInTimeLock` to finish narrowing before reopening after a short move.

The Lens draws a feathered ring around the camera and suppresses the original XRI carrier. This approximation changes rendered pixels only. Check field of view and perceived comfort on glasses. A [72-frame replay](/reports/comfort.json) compared controller values and inspected the projected vertices through pauses, early release, overlapping requests and reversals. The [live test](Player.md#preview-motion-and-effects) also checks color, width and release.

## Inspect XR Hands

The XR Hands 1.10.0 **HandVisualizer** and **Gestures** samples exercise a different path from a controller rig. Compare [synthetic joint motion](/reports/xr-hand-visualizer.json) with the [Gestures replay](/reports/xr-gestures-poses.json). The [hardware notes](../Validation/device.md) record the user-observed improvement in the smaller mesh test. The full Gestures scene still needs performance work on glasses.

### Read missing listener warnings

In Unity’s XR Hands 1.10.0 Gestures scene, 16 detectors each contain two empty receiver references on gesture start and another two on gesture end. Those 64 PS218 warnings reflect the original scene. The affected entries name the debug panels for selected and detected shapes. In the Inspector, expand a **Static Hand Gesture** and inspect its performed and ended lists. A missing or unassigned target has no instance to invoke.

The bridge leaves those slots disconnected and preserves the other valid listeners. Reconnect a missing target in your own copy only if that panel is part of the intended experience. Check the label and the event count on both hands after editing the list.

### Compare hand update costs

The same two scripted hands open, curl and recover after one hand briefly disappears. In three alternating runs per version, the median time per translated frame fell from **24.8 to 17.8 ms** in Gestures and **11.2 to 7.3 ms** in HandVisualizer. Each run measured 120 ticks on the same Mac. The chart reports the middle result of three medians and the middle result of three 95th percentiles.

Both builds kept 50 visible joint lines. Gestures retained 690 active objects, 219 enabled mesh visuals and 68 text elements at the checkpoint. Each build ran both phases of XR Hands. The new runtime shares read-only joint calculations, redraws straight links with fewer intermediate values, and reuses canvas projections until a transform changes. [Inspect all 12 runs](/reports/hand-frames.json).

These are CPU measurements inside the translated scene tick in Lens Studio Simulator. They include synchronous drawing calls. They exclude acquiring the camera image, generating sensor poses, GPU completion and display latency. The original full scene felt slow to a wearer. The updated full scene still needs an on-device test. Use **Hand Lab** to check physical alignment before enabling extensive debug UI.

The SPECS input path supplies 21 tracked landmarks per hand. PolySpecs estimates the palm and four metacarpals to populate 26 XR Hands slots. Use **Estimates** in Hand Lab to inspect those positions and check tracking flags before using the joints in a custom gesture.
