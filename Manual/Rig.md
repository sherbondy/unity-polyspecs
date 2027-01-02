# Test an existing XRI rig

Start with the rig and input actions your project already uses. Test one interaction at a time. PolySpecs can translate selected XR Interaction Toolkit components in place. A rig that also expects controllers, a particular OpenXR runtime or vendor services may still need input changes.

For an unresponsive rig, check [input actions, fallback devices and interactors](Input.md). Compare [nine ray paths](Input.md#inspect-a-ray) before changing control points or editing the original prefab.

For a dial, slider or keyed socket, [test a custom XRI control](Controls.md). Try the two-hand replay and then repeat it with the same scene in Unity. For the [Updraft sample](https://polyspecs.dev/samples/updraft/), compare the visual position, selected stop and active interactor separately.

## Establish a baseline

1. In a separate Unity project, [install the SDK](Install.md) and use Package Manager to import **Starter Assets** from XR Interaction Toolkit 3.7.0. Install any sample dependencies shown by Unity.
2. Open the included demo scene and verify the controls in Unity. Count active XR Origins, interaction managers and event systems. Resolve duplicates before adding any more input components.
3. Exit Play Mode. In **Tools / PolySpecs / Build and Preview**, select **Standalone game**. Run **Analyze**. Start with errors, then group warnings by code. A repeated unsupported component may account for dozens of entries.
4. Preserve the existing rig for the first export. Use **Add hand rig** on new scenes that need a provider. Installing a second set of interactors over an existing rig can make two sources compete for one selection.
5. In Lens Studio, inspect the Preview log and test one hand at a time. A successful startup only confirms that the Lens initialized. Verify the object, the callback and the visual state on every interaction.

![The hand and interactor controls in PolySpecs Hand Lab. Use the included rig as a reference when inspecting a different project.](../docs/public/images/unity-hand-lab.png)

### Configure the Starter Assets teleport layer

In **Project Settings / XR Plug-in Management / Project Validation**, the XRI 3.7 Starter Assets sample expects interaction layer 31 to be named **Teleport**. If the slot is empty, **Fix** assigns that name. This setting belongs to XRI. Unity physics layers and rendering layers have separate names and masks.

If your project already uses interaction layer 31, review the interaction masks on the teleport ray and its destinations before renaming anything. Changing a name leaves the bit selected on objects that already use it.

## Bring a controller rig to SPECS

Check **Left Hand**, **Right Hand**, **Left Controller** and **Right Controller** on the XR Input Modality Manager. The manager switches the active GameObjects as input changes. A controller-only project can have a working ray in Unity and no dedicated hand objects.

- Assign a hand root for each side that needs its own visuals or bindings. Verify the left hand can appear and disappear while the right hand keeps its selection.
- An empty hand slot can reuse the corresponding controller root in the standalone Lens. The root must contain an interactor other than a socket and must be separate from the manager object. [PS488](https://polyspecs.dev/diagnostics/#PS488) identifies the affected side. Controller art under that root can appear with the hand. Replace it or assign a hand root if you see a controller model.
- Inspect the input actions on the reused rig. A tracked pose and pinch can drive a ray or grab. Bind a visible control for any required thumbstick, extra button or device-specific action. The build leaves the Unity scene and its controller assignments intact.

The Lens supplies tracking at startup. The standalone build skips automatic initialization of desktop XR loaders. Scripts that explicitly call a vendor service still need a working provider on the target. For a test with generated tracking, inspect the [per-hand input switch](../Validation/simulator/beacons.json) and [controller and hand playback](../Validation/simulator/gimbal.json).

## Run four small acceptance tests

| Original XRI sample | Action | What the simulator verified |
| --- | --- | --- |
| Starter Assets | Aim at the dynamic attach torus, pinch, move diagonally and release | One selector, movement, affordance transitions and changes to material properties. [Trace](../Validation/simulator/xr-start-input.json) |
| Hands Interaction Demo | Pause the tutorial and drag its timeline | The sample’s slider, time label and seek to 70 percent. [Trace](../Validation/simulator/xr-hands-input.json) |
| World Space UI | Use an index tip, drag a slider and select a dropdown item | Poke acquisition, value changes and dropdown selection. A far selection also disables a world panel and releases its collider, hover and selector. [Trace](../Validation/simulator/xr-ui-input.json) |
| Spatial Keyboard | Focus the field by ray and alternate hands on the keys | Eleven pokes, modifiers, insertion, deletion, clear and submit. [Trace](../Validation/simulator/xr-keys-input.json) |

Each trace adds a simulator-only input driver to a separate build. It supplies poses and checks the result through the exported scene. The [unassisted launches](https://polyspecs.dev/validation/#original-unity-projects) run without this driver. The original project files and tutorial media are separate Unity downloads.

Use the [XR Interaction Toolkit Examples](Stations.md) to try a replenishing peg rack, a claw machine and a lock with a working key. The [hand input viewer](Stations.md#follow-the-hands) shows the separate poses used for each step.

## Follow one interaction

**Far selection**. Check the hand ray origin against the index and thumb, then watch the reticle as it crosses the target. Verify the physics mask and XRI interaction layers. A pinch should acquire exactly one target. Move the hand sideways and then release it. Releasing away from the original collider should end the grab.

**Direct touch**. Bring the index tip toward a button from the front. Check hover, press, retreat and exit. Keep the finger inside the button for several frames and confirm a single click. Test off-axis approaches, withdrawing behind a panel and tracking loss. See [Poke and Unity UI](UI.md) for the UI Interaction setting and XRI poke filter.

**Affordances**. Compare the value on the material property block with the rendered color or scale. A custom property can animate successfully while the current shader ignores it. PS433 identifies that case. Check the [six-state feedback trace](../Validation/simulator/responses.json) and the [hand highlight test](../Validation/simulator/highlights.json).

**Tracking loss**. In [Hand Lab](Hands.md), switch between bones and meshes, spread the fingers, close both hands and roll the wrists. Move a hand out of view during a pinch. It should release its selection and hide on loss. Returning an open hand should never invent a press.

### Check a line and reticle

Use the visuals already on an XRI rig. For a bare hand rig, [add a pointer or a skeleton](Hands.md#set-up-a-rig). Avoid attaching two beam renderers to the same interactor.

| If you use | Check in Unity and Lens Studio |
| --- | --- |
| [XRRayInteractor and NearFarInteractor](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Sunbow/Runtime/SunbowTrial.cs) | Start with a distant target. Sweep across the edge, then approach until the near interactor takes over. Compare the chosen hit, line points and endpoint. |
| [Custom line data](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Raylight/Runtime/RaylightTrial.cs) | Follow an `IAdvancedLineRenderable` or `ICurveInteractionDataProvider` through `XRInteractorLineVisual` or `CurveVisualController`. Check the first and last points as you move the origin. |
| [XRInteractorReticleVisual](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Chromatic/Runtime/ChromaticTrial.cs) | Check the reticle on first hover, selection and exit. Try both settings for visibility during selection. Confirm the visible material changes along with the event. |

Compare the line positions as well as the events. In the [custom line test](../Validation/observations/raylight.json), the initial curve’s midpoint and endpoint each differed by one float step. In the [near-far test](../Validation/observations/sunbow.json), the endpoint differed by 0.0000019 Unity units when the target disappeared. Hover, selection and release events agreed. Both runs remain [outside the comparison limits](Performance.md#inspect-differences).

For a button, [Spinet](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Spinet/Runtime/SpinetTrial.cs) exercises the XR Examples poke affordance during press and release. [Diptych](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Diptych/Runtime/DiptychTrial.cs) covers focus and teleport visuals. The scripted poses isolate the rig’s response. Check fingertip alignment, depth and motion on glasses before shipping.

### Compare the input path

The standalone build compiles the installed XRI package’s interactor code and connects it to Lens tracking, physics and UI. Start with the first differing observation when a gesture behaves differently in your game.

| Symptom | What to compare in Unity and the Lens |
| --- | --- |
| The ray passes through a target | Inspect the [sampled ray and occlusion](../Validation/simulator/prism.json), then [caster hits](../Validation/simulator/searchlight.json). Check collider layers before changing the curve. |
| A finger crosses a small target | Check [direct sweeps and trigger contacts](../Validation/simulator/kestrel.json) or [poke depth and filtering](../Validation/simulator/thimble.json). |
| The pointer jumps during a grab | Compare the [near and far attachment points](../Validation/simulator/bascule.json), then change hands. Inspect [scaling, transfer and throw](../Validation/simulator/belfry.json) separately. |
| A socket steals a held object | Inspect [registration and socket order](../Validation/simulator/junction.json) and the [group override and priority](../Validation/simulator/berth.json). |
| A gaze target selects too early | Check [dwell, target timing and snap volumes](../Validation/simulator/iris.json) with a fixed pose first. A supplied gaze ray can come from the head or a test driver. This check uses generated input. |

## Choose between overlapping targets

Place two grab interactables close enough to reach at once. Give each a collider and make sure both share an interaction layer with the hand. Select the interactor and assign an [XR Target Filter](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/target-filters.html) as its **Starting Target Filter**.

| Goal | Setting | How to check |
| --- | --- | --- |
| Prefer the nearest visible edge | Choose **Collider Volume** for the interactable’s distance calculation. Add a Distance evaluator. | Hold your hand by the edge of a wide panel with a smaller object nearby. Compare with **Transform Position**. |
| Favor the object in front of the viewer | Add an Angle Gaze evaluator and assign the XR Origin camera transform. | Turn your head while the candidates remain in range. A camera transform uses head direction. Eye tracking requires a separate pose source. |
| Keep a recent selection easy to reacquire | Add a Last Selected evaluator and set **Max Time**. | Release one object. Return immediately, then wait for the preference to decay. |

The filter multiplies weighted scores and puts the highest score first. A negative score removes the target. Zero keeps the target available. To test without filtering, disable the filter component. To change filters after startup, set `interactor.targetFilter`.

On [XR Ray Interactor](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-ray-interactor.html), clear **Hit Closest Only** to let a filter rank several hits. Test once with an ordinary solid collider between them. The ray stops at the obstruction. For curved rays, candidates come from the first segment with a hit. On [Near-Far Interactor](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/near-far-interactor.html), compare the near sorting strategy with and without a filter.

Use one built-in **XR Target Filter** per GameObject. Custom target ranking and custom target evaluators require Unity. [PS487](https://polyspecs.dev/diagnostics/#PS487) identifies these configurations.

## Gate selection with C# filters

To let a locked chest highlight while blocking a grab, leave the hover path open and add an [IXRSelectFilter](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/interaction-filters.html) to the chest’s **Starting Select Filters**. Put a rule on the Interaction Manager instead when it should apply to every candidate. An interactor can add a rule for one hand.

- Check `canProcess` first. A filter that cannot run is skipped. Return false from `Process` to reject a candidate.
- Test `IsHoverPossible` and `IsSelectPossible` separately. Use `IXRHoverFilter` to gate hover. An `IXRInteractionStrengthFilter` can adjust the intensity that drives the visible affordance.
- For dynamic rules, update the runtime lists such as `selectFilters`. Keep a reference for removal. [AccessRule.cs](../Validation/Runtime/Clients/AccessRule.cs) and the [filter recording](../Validation/simulator/interlock.json) exercise the manager, interactor and interactable paths.

For tactile feedback, assign **XR Poke Follow Affordance** to a movable surface. Keep the collider on the fixed parent so that a press does not move the hit plane. Check the surface in local space after LateUpdate. Compare the [poke recording](../Validation/simulator/tactile.json), including release under non-uniform scale. The [teleport recording](../Validation/simulator/beacon.json) follows Unity's **Multi Anchor Teleport Reticle** as the selected destination changes. Both comparisons run the original XRI Starter Assets scripts with programmatic inputs.

## Track the hands on an object

To show which hands hold a two-hand tool, read `interactorsSelecting` on its **XR Grab Interactable**. Check each entry’s identity. If the first hand lets go, the other hand can move to index zero. Use `interactorsHovering` to highlight the tool for hands that are in range.

From a hand, read `interactablesSelected` and `interactablesHovered` instead. These lists update in place. Treat them as read-only and let the interaction manager handle entries, exits and cancellations. If you need to cancel several hovers, copy the targets before you iterate. Cancelling during a `foreach` over the live list invalidates its enumerator.

## Start with an object in a socket

1. Assign **Starting Selected Interactable** on an [XR Socket Interactor](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-socket-interactor.html). For a spawned object, assign it in `Awake`. Changing the field after the first selection does not request a new grab.
2. To snap nearby objects, add a trigger collider. Check the physics layer matrix and use a Rigidbody on the grabbed item. A socket with no trigger can still start filled or receive an explicit selection through the interaction manager.
3. Grab the object with a hand. Move it out of range, release, and bring it back. Disable the socket during a grab and check `args.isCanceled` before spawning a replacement.

Read the original attachment pose from the selection event. The returned `Pose` is a snapshot. Read `GetAttachTransform` separately for the moving transform.

```csharp
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

public static class Grip
{
    public static void RestoreRayAttach(SelectEnterEventArgs args)
    {
        if (args.interactorObject is XRRayInteractor ray)
        {
            var item = args.interactableObject;
            var original = ray.GetLocalAttachPoseOnSelect(item);
            ray.GetAttachTransform(item).SetLocalPositionAndRotation(
                original.position, original.rotation);
        }
    }
}
```

Register the handler with `selectEntered.AddListener(Grip.RestoreRayAttach)` on an interactable when the design calls for pulling the object toward the hand. Remove the listener in `OnDisable`. Test a second hand separately. Each hand has its own attachment.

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

Two independent Simulator tests compare 2,048 positions each against Unity over both black and blue backgrounds. One uses the [package shader](../Validation/simulator/wrist.json), the other a local copy of the [XRI Hands Interaction Demo material](../Validation/simulator/xr-wrist.json). Each uses linear transparency, a white test surface and two falloffs, including a shifted center, new axis scale and grain. The greatest measured difference was one level out of 255. This checks the shader on flat geometry. Follow the tracking-loss and wrist-roll tests above to evaluate an actual hand.

## Movement and comfort

Use the XR Origin to move through the virtual world. The physical hands, head pose, pointers and body collider need to stay in the same virtual frame. A second camera offset or hand-root correction can double the motion.

- **Teleportation** supports areas, anchors, queued requests, delay and selected orientation rules. Assign the destination transform on each [Unity teleportation anchor](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/teleportation-anchor.html). For a hand ray, check the resulting heading. Custom volume filters may fall back to the farthest active anchor. [Teleport trace](../Validation/simulator/travel.json)
- **Continuous and snap movement** use the XRI locomotion mediator and body transformer. [Compare teleportation, turning and body movement](../Validation/simulator/mooring.json). A [continuous move provider](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/continuous-move-provider.html) still needs movement input. Adapt controller-only stick bindings before testing on glasses.
- **Grab movement, climbing, gravity and jump** share the virtual body. Verify cancellation when a tracked hand disappears. Inspect slopes, capsule sweeps, steps and head height near a doorway. [Two-hand movement and climbing](../Validation/simulator/towline.json) and [capsule movement](../Validation/simulator/capsules.json)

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

The narrowest active opening wins. Change the blend color during the effect to check that the edge updates. Set `Time.timeScale` to zero during a fade and watch `controller.currentParameters.apertureSize`. The controller uses [elapsed time](https://docs.unity3d.com/6000.7/Documentation/Manual/time-handling-variations.html), so the fade continues. Set `easeInTimeLock` to finish narrowing before reopening after a short move.

The Lens draws a feathered ring around the camera and suppresses the original XRI carrier. This approximation changes rendered pixels only. Check field of view and perceived comfort on glasses. A [72-frame replay](../Validation/simulator/comfort.json) compared controller values and inspected the projected vertices through pauses, early release, overlapping requests and reversals. The [live test](Player.md#preview-motion-and-effects) also checks color, width and release.

## Inspect XR Hands

The XR Hands 1.10.0 **HandVisualizer** and **Gestures** samples exercise a different path from a controller rig. Compare [synthetic joint motion](../Validation/simulator/xr-hand-visualizer.json) with the [Gestures replay](../Validation/simulator/xr-gestures-poses.json). The [hardware notes](../Validation/device.md) cover mesh alignment and the performance cost of the full Gestures scene.

### Read missing listener warnings

In Unity’s XR Hands 1.10.0 Gestures scene, 16 detectors each contain two empty receiver references on gesture start and another two on gesture end. Those 64 PS218 warnings reflect the original scene. The affected entries name the debug panels for selected and detected shapes. In the Inspector, expand a **Static Hand Gesture** and inspect its performed and ended lists. A missing or unassigned target has no instance to invoke.

The bridge leaves those slots disconnected and preserves the other valid listeners. Reconnect a missing target in your own copy only if that panel is part of the intended experience. Check the label and the event count on both hands after editing the list.

### Compare hand update costs

Start with **HandVisualizer** to check the mesh, then open **Gestures** to test recognition and the debug panels. The two scenes have similar triangle counts. Gestures has more objects and scripts to update each frame.

1. Enable [Profile frames](Performance.md) and repeat an open hand, a fist, a pinch and a brief loss of tracking in each scene.
2. Hide debug panels and joint lines one at a time. Compare CPU times for the same poses. Keep the hand mesh and the gesture you want to test active.
3. Check the final scene on glasses. Simulator CPU times exclude camera capture, tracking, GPU completion and display latency. For the observed device behavior, see [hardware results](../Validation/device.md).

The SPECS input path supplies 21 tracked landmarks per hand. PolySpecs estimates the palm and four metacarpals to populate 26 XR Hands slots. Use **Estimates** in Hand Lab to inspect those positions and check tracking flags before using the joints in a custom gesture.
