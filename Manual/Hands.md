# Hands, rays and direct touch

Open **Orbit Foundry** for near and far selection or **Hand Lab** to exercise two native XR Poke Interactors. Both scenes are in `Playground/Assets/PolySpecs Arcade`. Enter Play Mode and open **Tools / PolySpecs / XR / Hands Simulator**. The Lens Studio preview also accepts touch input. A mouse drag exercises a different path from a tracked index finger.

![Hand Lab in the Unity Editor](../docs/public/images/unity-hand-lab.png)

## Set up a rig

1. Start with one main camera. Add **Tools / PolySpecs / Add Scene Volume**. Set **Centimeters Per Unit** to 100 for real scale. A tabletop model can use smaller units. Position controls where a hand can reach them.
2. Choose **Tools / PolySpecs / XR / Add hand rig**. This creates a `PolyHands` provider, left, right and touch interactors and pointer art. It reuses the scene’s XR Interaction Manager. For an existing PolySpecs rig, choose **Add pointer visuals** separately.
3. Attach colliders to targets. Choose **Make selection grabbable** for a pickup. Check the physics layer, interactor mask and XRI interaction layer. Use an `XRSimpleInteractable` with `selectEntered` for a 3D button. For feedback, give `SpecsFocus` separate hover and press geometry. Moving its art leaves the collider stationary.
4. Choose **Add hand skeletons** to see joints. In **Signal Garden** and **Hand Lab**, use the color of the markers to distinguish measurements from estimates. Hand Lab lets you hide inferred points and bones separately.
5. Choose **Add hand meshes** for a pair of skinned gloves. Configure the scene volume first. Each installation uses the current scale and a uniform tracking origin. Run the command again to add a missing hand. Existing controllers are reused.

For a ray test, select **Right**, **Tracked** and **Ray** in the simulator. Drag in the camera preview, then hold the pinch. Switch hands to leave the first one in place. Choose **Release both** to check cancellation. For near input, switch to **Fingertip**, align to a selected object, then advance the **Depth** slider from the camera side of its surface.

![Hands Simulator](../docs/public/images/hands-sim.png)

## Inspect a skinned hand

![Hand Lab in Lens Studio with a blue open hand and a mint fist. Amber dots mark estimated joints.](../docs/public/images/hand-lab-mesh.png)

The image shows a synthetic pose in Lens Studio. Turn **Bones** off in Hand Lab to inspect the surface. Spread the fingers, curl them and roll the wrist. Look for a continuous palm and a stable web between the thumb and index finger. Turn **Mesh** off and **Bones** on to inspect the chains alone. Turning both off leaves joint markers. **Reset** restores all overlays and both UI interactors.

For your own scene, the installer creates editable mesh and material assets in `Assets/PolySpecs Hands`. Each hand uses a standard `XRHandTrackingEvents`, `XRHandSkeletonDriver`, `XRHandMeshController` and `SkinnedMeshRenderer`. To reuse a project material, call this from an Editor script with your scene rig and material.

```csharp
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using UnityEngine;
using UnityEngine.XR.Hands;

public static class GloveSetup
{
    public static XRHandMeshController AddRight(PolyHands rig, Material surface)
        => VisualSetup.InstallSkin(rig, Handedness.Right, surface);
}
```

Unity drives the generated hand during the Dynamic update. Each wrist is the root of five finger chains. The renderer follows tracking loss. A partial hand can hold a missing joint's previous transform. Check individual pose validity before using the fingertip as an input.

SPECS attachment rotations use different axes from a Unity hand rig. The bridge derives the wrist from the knuckle span and the direction toward the middle finger. It points each joint’s local +Z down the finger and carries the dorsal axis through the bend. Thumb roll changes as the thumb reaches across the palm. This is an estimate. Compare the [mesh check](../Validation/hand-skin.json) against your own rig before using custom bone axes.

## Where the ray starts

A visible beam starts between the tracked thumb and index tips. The targeting ring shows the hit selected by XRI. Snap's world-space aim ray drives targeting, so the line between your pinch and the hit can differ from the mathematical ray. Near a control, direct interaction takes priority and hides the beam. A valid aim with missing tip measurements shows only the ring. Tracking loss cancels input and hides the art.

SPECS provides camera-relative attachments. Each ObjectTracking3D owner is a child of the tracked world camera. Read each attachment’s world transform, apply the inverse of the game volume and reflect Z once. The inverse volume includes the centimeter scale. GestureModule supplies world-space origin and direction directly. Applying the camera transform again makes the hit drift when you turn your head. Avoid compensating with a fixed offset, parenting the game volume to a hand, or editing the generated camera scale.

A full hand exposes 26 XR Hands pose slots. The palm and four non-thumb metacarpals are estimates derived from neighboring points. Check `SpecsHands.TryGetPose` and the estimated mask when a feature needs measurements. Orientation and provider calibration can differ between XR systems. No joint radius is supplied. Missing joints remove only their incident bones. A ray is insufficient to infer a skeleton.

To check the visuals, [compare the two XRI line types and the reticle](Rig.md#check-a-line-and-reticle). If both hands point at the same target, lower one hand. Only its beam and joint markers should disappear. Then hold a pinch and rotate the remaining wrist while watching the hit ring.

## Read joint motion

For a swipe or throw, check the return value on each frame. A stationary finger has a valid velocity of zero. A newly tracked finger has no previous pose to compare.

```csharp
using UnityEngine;
using UnityEngine.XR.Hands;

public static class HandMotion
{
    public static bool TryIndexVelocity(XRHand hand, out Vector3 velocity)
    {
        velocity = Vector3.zero;
        if (!hand.isTracked) return false;
        XRHandJoint tip = hand.GetJoint(XRHandJointID.IndexTip);
        return tip.TryGetLinearVelocity(out velocity);
    }
}
```

Standalone builds that read linear or angular velocity can estimate both from consecutive valid poses in tracking space. The runtime uses unscaled time and the shorter rotation between orientations. It skips the first sample, tracking gaps and intervals longer than 250 ms. Use `TryGetAngularVelocity` for radians per second. Convert the direction through the XR Origin when moving an object in world space.

## What the V sign does

In Orbit Foundry, hold up your **right** index and middle fingers with the ring and little fingers folded. The thumb is free. The hold indicator fills for 0.21 s. Once recognized it toggles **Show paths**, the same action as pressing the 3D button. A dotted path identifies each planet’s matching socket. Open your hand for at least 0.25 s before repeating. A V toggles the guides once and never places a planet.

The sample counts bending at the knuckles and pauses a pending hold for up to 75 ms of classification dropouts. The first matching observation starts the timer. Only consecutive matches add time, with a maximum of 100 ms per frame. Time spent in a classification dropout does not count. A zero-second hold fires immediately. Full tracking loss resets the gesture. Check the cue below the game if a finger is hidden. For custom gestures choose **PolySpecs / Custom Gesture**, assign the source, extended and curled masks, pinch range, distance tests and timing. An assigned XR Hand Shape or XR Hand Pose replaces the masks. Pose orientation uses the tracking origin, camera and optional target.

## Poke a Canvas

1. Use a **World Space** Canvas, its event camera and one EventSystem. Select the Canvas and choose **Tools / PolySpecs / XR / Enable spatial UI on Canvas**. Check for `XRUIInputModule` and `TrackedDeviceGraphicRaycaster`. Ensure the front of the Canvas faces the player.
2. For a dedicated XRI rig, add an `XRPokeInteractor` for each hand. Set **Handedness**, select that GameObject and choose **Drive selected XR Poke Interactor**. Check **UI Interaction**. Keep an independent near interactor from submitting duplicate clicks for that hand.
3. Add a Unity Button, Toggle or Slider. Keep its target graphic raycastable. Put `SpecsUIFeedback` on the control, link the Selectable, an outline child and the accent graphics. Turn off **Raycast Target** on decorations. Feedback animates on pointer enter, down, up and exit without changing the hit rectangle. A short pulse keeps click-on-down visible.
4. For a 3D target using stock poke, add a collider, an `XRSimpleInteractable` and `XRPokeFilter`. Check the local poke axis, depth and allowed approach angle. A Canvas does not need a physics collider per control.

### Acceptance test in Hand Lab

- Bring an index finger toward **Poke to count** from the front. Observe hover, contact and release. Holding should count once. Withdraw completely before repeating.
- Press **Right UI ON**. A right poke on the Canvas now leaves the count unchanged. Left poke still increments. **Reset** is a 3D control and remains usable with either hand.
- Move the weight slider. Turn wires and estimates off and on. Occlude one hand, then re-enter. No stale press or floating skeleton should remain.
- On glasses, hold your hand still and turn your head. Verify both tip dots remain over their fingers. Repeat at two depths with both hands, then try a far target. Record which sample and build you used if reporting drift.

Orbit Foundry’s Show paths and Reset are 3D interactables. Cloud Post and Hand Lab provide actual world-space Unity UI controls. See [feature coverage](Compatibility.md) for limits on native components and custom filters.

## Trace a poke

Select **Down** to see a world-space Button get a pointer press. Step forward until you see **Up**. The counters compare one Unity 6.7 player with its signed Lens in the Simulator. The blue ring marks the Unity position and the green dot marks the Simulator position.

In **Poke · click on release**, the tip selects the button before the EventSystem sends `pointerDown`. When the tip retreats, selection ends before the button gets `pointerUp` and `onClick`. In **Poke · click on down**, all three arrive in the same recorded update. Set [`clickUIOnDown`](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/api/UnityEngine.XR.Interaction.Toolkit.Interactors.XRPokeInteractor.html#UnityEngine_XR_Interaction_Toolkit_Interactors_XRPokeInteractor_clickUIOnDown) on the interactor to choose this behavior. Show a short visual pulse for a click that starts and ends in one update.

Try **Ray · release outside**. The ray leaves the button while held. The original button still receives `pointerUp`, but its click count stays at zero. Put game actions on `onClick` and use the pointer events for visual feedback.

The [Keystone test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Keystone/Runtime/KeystoneTrial.cs) drives both interactors with scripted poses and records the result at the start of each `Update`. Counts start at zero for each excerpt. Measurements describe this Canvas in the [recorded run](../Validation/simulator/keystone.json). Actual hover distance and time between events depend on your rig, tracking and frame rate. Try the same sequence in **Hand Lab** with your own hands.

## Switch from controllers to hands

Use Unity’s [XR Interaction Simulator](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-interaction-simulator-overview.html) to check device changes before putting on the glasses. It supplies simulated devices to the Input System. The SPECS Simulator in Lens Studio runs the exported Lens.

1. In Unity 6.7, install **XR Interaction Toolkit 3.7** and **XR Hands 1.10**. Import **Starter Assets** and **XR Interaction Simulator** from the toolkit’s Samples tab.
2. Start with one action-based XR Origin. Add the **XR Interaction Simulator** prefab to a separate test scene, or use automatic instantiation. Keep only one simulator active. The paired test includes **AR Foundation 6.7.1** and **XR Plug-in Management 6.0.0** so Unity also compiles the XR Simulation origin adjustments. When exporting the test, include the prefab in the scene.
3. Enter Play Mode and focus the Game view. Use the left and right bracket keys to target the corresponding controller. Press the same bracket twice to switch modes. Watch for the controller to leave and the hand to appear.
4. With the right hand active, hold **M** for pinch, **N** for poke and **K** for grab. Release each key before the next gesture. Switch back to controllers. Confirm that the hand stops driving the interactor and that a squeeze only selects once.
5. For a live build, remove the simulation prefab and run [Hand Lab](#acceptance-test-in-hand-lab) with real tracking. Test losing sight of a hand during a pinch and returning with the fingers apart.

The [paired recording](../Validation/simulator/trident.json) runs the original simulator prefab and a [keyboard driver](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Trident/Runtime/TridentTrial.cs). It compares controller values, HMD state, switches between devices, joint poses and the three expressions. It does not measure optical tracking accuracy or the time between your real hand moving and the display updating.

## References

[Unity XR Hands 1.10](https://docs.unity3d.com/Packages/com.unity.xr.hands@1.10/manual/index.html) · [XR Poke Interactor 3.7](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-poke-interactor.html) · [Poke and uGUI](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/poke-interactions-with-ugui-objects.html) · [Snap hand tracking](https://docs.lensstudio.com/develop/frameworks/interaction-kit/handtracking) · [Gesture Module](https://docs.lensstudio.com/develop/capabilities/interaction/gesture-module)
