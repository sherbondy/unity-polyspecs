# Build a custom XRI control

Use an XR Interaction Toolkit component when the interaction itself has a shape. A rotary dial reads an angle, a slider reads distance along one axis, and a socket chooses an attachment point. Updraft uses the same C# control for a far pinch and a fingertip press.

## Fly Updraft

Move **Wind** to the leftmost mark and **Lift** one step right of center. The targets turn mint. Press **Fly**, then aim for the next pair. Switch between **Ray** and **Poke** or use two fingers together on a touchscreen.

The browser runs the exported [Updraft](https://polyspecs.dev/samples/updraft/) methods, mesh transforms, collision tests and XRI callbacks locally. **Ray** puts a synthetic hand away from the instruments and sends a pinch along the cursor ray. **Poke** moves the simulated index tip from a hover position to the front of the collider. Watch the two hand readouts and the active mesh level. Browser shading and font metrics differ from both Unity and Lens Studio.

Select **Run two-hand test** to replay the Simulator input sequence. It checks a blocked launch, loses tracking during a drag, adjusts both controls at once, resets in midair, completes three trips and starts over. The input portions run slowly so you can inspect them.

## Open the Unity scene

1. [Download the starter](Arcade.md). Open **Assets / PolySpecs Arcade / Updraft / Updraft.unity**. In an existing project with all three packages installed, choose **Tools / PolySpecs / Samples / Updraft**.
2. Select **Updraft / Heading**. Its Box Collider covers the whole arc. Its moving child carries the needle. Rotate the child independently and notice that the collider stays put. Undo that rotation before testing.
3. Enter Play Mode. Move a pointer across the dial. Look for the thin arc on hover, a growing ring on selection and a mint mark at the matching notch. Drag outside the dial before releasing. The same interactor owns the drag until release or cancellation.
4. Select **Lift**. The knob runs from −0.18 to +0.18 local units. Stop at the fourth position. The second instrument can be adjusted while the first stays selected.

![Both controls in Unity Play Mode. The left ray is on Wind, the right finger is on Lift and the launch switch has turned mint.](../docs/public/images/updraft-controls.png)

## Read the attachment

Open [UpdraftControl.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/UpdraftControl.cs). It derives from [XRBaseInteractable](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/api/UnityEngine.XR.Interaction.Toolkit.Interactables.XRBaseInteractable.html). Its `ProcessInteractable` override reads the selecting interactor once in the Dynamic phase.

```csharp
if (updatePhase != XRInteractionUpdateOrder.UpdatePhase.Dynamic) return;
if (!isSelected || firstInteractorSelecting == null) return;

var attach = firstInteractorSelecting.GetAttachTransform(this);
var local = transform.InverseTransformPoint(attach.position);
```

This is an excerpt for an override that has already called the base implementation. Use the interaction’s attachment point so a distant ray can move the handle without moving a finger all the way to it. Transform to local coordinates before deriving a value. Tilting the entire instrument panel then preserves the direction of the control.

| Instrument | Measurement | What to verify |
| --- | --- | --- |
| Wind | Angle from the local positive Y axis, with 31° between notches | A small radius around the pivot leaves the value alone |
| Lift | Local X divided by half the travel | A drag past an end stops at that end |
| Fly | A valid selection followed by a normal release | A blocked launch can hover and cannot depress the switch |
| Reset | A normal release, even during flight | Both gauges, all lights and the balloon return to the start |

The two gauges use a 0.56-stop threshold before rounding to the next notch. Small movements around a midpoint leave the control stable. The readout changes immediately while the handle eases toward the new position. Inspect the [control fields](https://polyspecs.dev/api/updraftcontrol/) and [interactor bindings](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit-interactors/).

## Handle cancellation and exit

Record the old value on `OnSelectEntered`. On `OnSelectExited`, read `args.isCanceled` in the callback. Tracking loss restores the previous value. Only a normal release can launch the balloon. Keep a call to the base override so event subscribers see the corresponding XRI event. The event arguments are valid during the callback.

Use `IsSelectableBy` to gate a press. Call the base implementation first, then check game state. Updraft allows Reset during a delivery, keeps Fly gated by `Ready` and blocks both gauges until the next stop. Keep hover and selection separate. Hover remains useful on a disabled action if it explains what is missing.

![Updraft during the second flight in Unity. The first beacon is lit and the launch label reads Away.](../docs/public/images/updraft-flight.png)

## Test on SPECS

Build **Standalone game** from **Tools / PolySpecs / Build and Preview**. Open the generated project in Lens Studio. Check the layer and trigger settings if a control appears without a hover response. Hold only the left hand in view, then repeat with only the right. Finally use a near fingertip on one control and a far pinch on the other.

In this scene, [SpecsInteractor](https://polyspecs.dev/api/specsinteractor/) uses its direct radius, poke radius and collider contact. This is a world collider test. For a Canvas button, use the [uGUI poke setup](UI.md) with the interactor’s **UI Interaction** option. See [XRI rig checks](Rig.md) before adding another hand provider to a scene that already has one.

## Keep focus after release

A hover tells you where a hand is pointing. Selection tells you which control it is holding. **Focus** records the last target chosen by an interaction group. This lets a user leave a key, look at the result and return without losing their place.

[Play Breakwater](Terrain.md#play-breakwater). Press **1** and let go. Aim at **3** without pressing. The hover rim now follows **3**, while an amber bar stays under **1**. Press **3** with the same hand and the bar moves. For two independent choices, put each hand in its own [XRInteractionGroup](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/api/UnityEngine.XR.Interaction.Toolkit.Interactors.XRInteractionGroup.html). Breakwater also has a group for the simulated touch pointer.

![Two independent groups after delivery two in Unity Play Mode. The amber bars are under keys 1 and 3.](../docs/public/images/breakwater-pair.png)

1. In Unity, add **XR Interaction Group** for the hand. Set **Interaction Manager** to the one managing the target. Include the hand interactor in **Starting Group Members**.
2. Choose a focus mode on the interactable. **None** skips automatic focus. **Single** transfers focus to the new group. **Multiple** lets groups share one target. Selection mode still controls whether both can hold the key.
3. Change the visual in the focus callbacks. Call the base implementation so existing listeners still receive the event. A group can leave a shared target while another stays. Read [isFocused](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/api/UnityEngine.XR.Interaction.Toolkit.Interactables.XRBaseInteractable.html#UnityEngine_XR_Interaction_Toolkit_Interactables_XRBaseInteractable_isFocused) before turning the bar off.

```csharp
protected override void OnFocusEntered(FocusEnterEventArgs args)
{
    base.OnFocusEntered(args);
    focusBar.SetActive(true);
}

protected override void OnFocusExited(FocusExitEventArgs args)
{
    base.OnFocusExited(args);
    focusBar.SetActive(isFocused);
}
```

These overrides go inside an XRBaseInteractable subclass with a GameObject called `focusBar`. The [sample source](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/BreakwaterKey.cs) commits a move only on an uncancelled select exit. Focus can outlive that selection. Inspect `focusInteractable` on the group or `interactionGroupsFocusing` on the target. An empty selection can clear focus. Use `FocusCancel` to cancel one group or `CancelInteractableFocus` to clear a target.

The [unchanged Unity focus example](https://polyspecs.dev/reports/xri-focus.json) ran through 25 transitions with 28 observations each. The [Simulator run](https://polyspecs.dev/reports/focus.json) matched all 700, including an action on focused objects, single-group takeover and cancellation. See [interactors](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit-interactors/#type-xr-interaction-toolkit-interactors-xrinteractiongroup), [interactables](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit-interactables/#type-xr-interaction-toolkit-interactables-ixrfocusinteractable) and [manager methods](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit/#type-xr-interaction-toolkit-xrinteractionmanager) for the supported calls.

## Use a custom socket

For a single drop point, use `XRSocketInteractor` and an attach Transform. For a grid, a custom socket can supply a different attachment per interactable. A lock can inspect a keychain during `CanHover` and `CanSelect`. Keep the grid and the lookup table on the socket. Releasing one object should free just that cell.

The [socket test](https://polyspecs.dev/reports/xri-sockets.json) sets up a two-by-two grid and a separate single socket. Six tiles carry either the matching or the wrong key. It checks simultaneous occupation, movement, lock rejection, vacant cells, and disable and re-enable transitions. Compare the [socket binding list](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit-interactors/#type-xr-interaction-toolkit-interactors-xrsocketinteractor) with [Unity’s socket API](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/api/UnityEngine.XR.Interaction.Toolkit.Interactors.XRSocketInteractor.html).

## What has been measured

| Test | Evidence |
| --- | --- |
| Lever, grip button, push button, joystick, knob and slider | [46 poses and 2,714 values](https://polyspecs.dev/reports/xri-controls.json) with a peak absolute difference below 0.00000012 |
| Grid socket, keyed grid and keyed single socket | [Ten transitions and 260 values](https://polyspecs.dev/reports/sockets.json) with zero measured difference |
| Updraft from the installed packages | [Simulator input trace](https://polyspecs.dev/reports/kit-updraft.json) through hover, two-hand control, cancellation, reset and three deliveries |

The component tests use unchanged scripts from [Unity’s XRI Examples](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples) in small generated scenes. The four frame schedules exercise the generated code. The Simulator compares a separate run against the Unity Play Mode values. These tests leave the original showcase levels, hand occlusion, device timing and comfort to check independently.

Standalone translation accepts application controls based on `XRBaseInteractable`, `XRSimpleInteractable` or `XRGrabInteractable` and custom sockets based on `XRSocketInteractor`. The [interactable list](https://polyspecs.dev/bindings/unityengine-xr-interaction-toolkit-interactables/) shows the available callbacks. Unsupported toolkit bases produce [PS439](https://polyspecs.dev/diagnostics/#PS439). Custom ray casters, arbitrary interaction filters, reflection and platform-specific controller dependencies still need review. Use [Play to Lens](Player.md) to keep those dependencies in the Editor while you test.
