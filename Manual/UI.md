# Poke and Unity UI

Start with **Hand Lab** for stock XR Poke Interactors, **Cloud Post** for uGUI controls, or **Orbit Foundry** for collider-based 3D buttons. All three are editable scenes in the samples package.

## Choose the target

| Target | Required setup | Example |
| --- | --- | --- |
| Unity UI | World Space Canvas, event camera, tracked raycaster, EventSystem and XR UI Input Module | Button, Toggle, Slider |
| 3D button | Collider and XRSimpleInteractable. Add an XR Poke Filter when required by the interactor. | Show paths and Reset |
| Pickup | Collider, Rigidbody and XRGrabInteractable | Orbit Foundry planets |

![Hand Lab with 3D controls, hand markers and a world-space UI panel in Unity](../docs/public/images/unity-hand-lab.png)

## Register a Canvas

1. Set **Render Mode** to **World Space**. Assign the main camera as **Event Camera**. Keep the Canvas front facing the approaching finger.
2. Select the Canvas and run **Tools / PolySpecs / XR / Enable spatial UI on Canvas**. Check for `SpecsCanvas`, `TrackedDeviceGraphicRaycaster` and a single active EventSystem using `XRUIInputModule`.
3. Add a **Button**. Keep its target graphic raycastable. Disable **Raycast Target** on decorative graphics that overlap the control.
4. Add `SpecsUIFeedback` to the target. Link the Selectable and the child graphics used for focus. Hover, contact, release and exit should change only the artwork.

## Drive stock XRI poke

Create a separate `XRPokeInteractor` for each hand. Set **Handedness** to **Left** or **Right**. Select each object and run **Tools / PolySpecs / XR / Drive selected XR Poke Interactor**. Check **UI Interaction** on each interactor intended to press UI. A second interactor submitting the same hand can cause duplicate clicks.

With **Click UI On Down** enabled, check the action at contact. Otherwise check it on release. Approach from the front and withdraw between activations. A missing index tip must cancel contact. The standalone mapping approximates direction, angle and depth. Test your actual Canvas thickness, scale and layer masks in both modes.

## Test both hands

Run **Hand Lab** and touch **Poke to count**. Hold still, withdraw and repeat. Each complete press should count once. Press the **Right UI** control to disable UI Interaction for that hand. The left finger should still work. The 3D Reset control stays available. Turn off estimates and bones to isolate joint markers.

![Hand Lab controls in the SPECS simulator](../docs/public/images/handlab-start.jpg)

## Test native controls

Open **Cloud Post**. Change a dropdown, drag the slider and toggle the lamps before dispatching an order. Compare the selected values, event order and handle movements in Unity and Lens Studio. A far ray can operate the same panel through a `SpecsInteractor` with UI enabled.

![Cloud Post in Unity with its world-space controls](../docs/public/images/post-unity.png)

The standalone UI path covers a subset of uGUI, including common Selectables and text. Check [feature coverage](Compatibility.md) and the [binding list](/bindings/) before depending on a particular member. Complex layouts, custom input modules, UI Toolkit and platform keyboards require separate validation.

## Further reading

[Unity XR Poke Interactor 3.7](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-poke-interactor.html) · [Poke interactions with uGUI](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/poke-interactions-with-ugui-objects.html) · [Hand rig setup](Hands.md)
