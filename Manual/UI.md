# Poke and Unity UI

Start with **Hand Lab** for stock XR Poke Interactors, **Cloud Post** for uGUI controls, **[Beacon Atlas](Text.md)** for scrolling and text entry, or **Orbit Foundry** for collider-based 3D buttons. Each scene is editable.

## Drag beyond a button

The blue board is a 140 × 90 Unity Image. Start inside the dashed hit area and drag the yellow marker past the edge. The marker should keep moving until release. Change the hit padding and try starting the same drag again.

Positive `Graphic.raycastPadding` shrinks the hit area. Negative padding extends it without stretching the art. Values follow **left, bottom, right, top** in the graphic’s local units. A parent mask or a blocking CanvasGroup can still exclude a point. Avoid overlapping expanded targets.

```csharp
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

public sealed class MoveMarker : MonoBehaviour, IDragHandler
{
    public Image board;
    public RectTransform marker;

    void Start()
    {
        // Give the left and right edges eight extra units of reach.
        board.raycastPadding = new Vector4(-8, 0, -8, 0);
    }

    public void OnDrag(PointerEventData e)
    {
        if (RectTransformUtility.ScreenPointToLocalPointInRectangle(
            board.rectTransform, e.position, e.pressEventCamera, out var point))
            marker.anchoredPosition = point;
    }
}
```

Attach this script to the board. Give the board a centered pivot. Parent the marker directly under it, center its anchors and clear its **Raycast Target** box.

Use `pressEventCamera` throughout a drag. The event camera under the pointer can change when a hand leaves the control. A true return value from [ScreenPointToLocalPointInRectangle](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/RectTransformUtility.ScreenPointToLocalPointInRectangle.html) means the ray hit the plane. Use `RectangleContainsScreenPoint` for an explicit bounds test. A screen-space overlay uses a null camera. A spatial panel should use its assigned camera.

The browser demo runs the translated [C# drag probe](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/Runtime/CanvasSpaceProbe.cs) against the exported transforms with a diagram for display. A [separate Lens Studio test](/reports/canvas-space.json) reads the marker position from the native scene after a drag to **(110, 22)**. Test physical reach and tracking loss on glasses.

### Keep feedback visible

Set `Graphic.color` for the source color. `CrossFadeColor` and `CrossFadeAlpha` change a separate tint on `CanvasRenderer`. A Selectable can also animate the same tint, so give a custom pulse its own child Image. Set **Raycast Target** off on that Image.

```csharp
pulse.CrossFadeAlpha(0.25f, 0.12f, true);
float parentAlpha = pulse.canvasRenderer.GetInheritedAlpha();
float opacity = pulse.color.a * pulse.canvasRenderer.GetAlpha() * parentAlpha;
```

The last argument keeps this fade moving when gameplay is paused. An enabled CanvasGroup multiplies opacity. **Ignore Parent Groups** stops that multiplication above the group. A disabled canvas, renderer culling or rectangular clipping can still hide the result. Transparent UI may still intercept input. Disable **Blocks Raycasts** or **Raycast Target** to let a hand pass through. [Inspect the renderer checks](/reports/graphics.json).

## Immediate mode controls

If a project already draws controls in `OnGUI`, start with its original C# methods. The standalone compiler recognizes a portable set of `GUI` and `GUILayout` calls. Build an orthographic scene with a [reachable panel](Panels.md#put-the-panel-within-reach). Check the same control with a ray and a fingertip.

```csharp
using UnityEngine;

public class ScoreStrip : MonoBehaviour
{
    public bool show;
    public int score;

    void OnGUI()
    {
        show = GUI.Toggle(new Rect(40, 40, 240, 72), show, "Show score");
        if (show)
            GUI.Label(new Rect(40, 128, 240, 72), score.ToString());
        if (GUI.Button(new Rect(300, 40, 180, 72), "Reset"))
            score = 0;
    }
}
```

Button, Toggle, Label, Box, Toolbar, text entry, horizontal and vertical sliders, selected style values, areas and row groups use portable drawing and hit testing. Keep calls in a stable order. PS231 flags a single pass per frame. Avoid relying on separate layout and repaint events, exact font metrics, custom skins or Editor GUI APIs. The [control replay](/reports/immediate.json) checks button release, dragging and text edits. Use the world-space Canvas path below for XRI interactor filters.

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

The standalone UI path covers a subset of uGUI, including common Selectables and text. Check [feature coverage](Compatibility.md) and the [binding list](/bindings/) before depending on a particular member. Test complex layouts with the target game. Custom input modules and UI Toolkit panels need separate integration.

## Focus and selection

Use one enabled EventSystem. Hover shows what each hand can press. Selection is shared by both hands. For a keyboard field, selecting a different control ends editing. A scroll cancels the pending row click.

A standalone scene can read `EventSystem.current.currentSelectedGameObject`, call `Selectable.Select()`, or change focus with `SetSelectedGameObject`. The bridge dispatches `ISelectHandler`, `IDeselectHandler` and `IUpdateSelectedHandler`. Directional search supports automatic, horizontal, vertical and explicit links. The lookup methods need a caller to drive focus. The portable runtime does not copy the complete Input Module navigation action map.

```csharp
using UnityEngine;
using UnityEngine.UI;

public sealed class NextControl : MonoBehaviour
{
    public Selectable first;

    public void MoveRight()
    {
        var next = first.FindSelectableOnRight();
        if (next != null && next.IsInteractable())
            next.Select();
    }
}
```

In Unity, connect **MoveRight** to a button's **On Click**. Disable a nearby automatic target and check that the next active control receives focus. For **Explicit** links, the method returns your assigned control. Check its active and interactable state before selecting it.

Read [Scrolling and text input](Text.md) for nested rectangular masks, drag capture and the SPECS keyboard.

## Layout at runtime

Use Horizontal Layout Group, Vertical Layout Group or Grid Layout Group for a row, a column or a fixed-cell grid. A LayoutElement can supply minimum, preferred and flexible sizes. Set a Content Size Fitter on the appropriate axis only. Avoid asking a parent and its children to control the same dimension. Compare sibling reordering, stretching, padding, pivots and inactive items after changing a list. The [layout trial](/reports/layout.json) exercises prefab insertion and reflow. See [Unity auto layout](https://docs.unity3d.com/Packages/com.unity.ugui@2.0/manual/UIAutoLayout.html).

## UI Toolkit

Start with a UIDocument and Panel Settings. Use explicit element names so a script can find controls through `rootVisualElement.Q<T>()`. The bridge measures the authored tree and maps supported text, images, buttons, sliders, toggles, dropdowns and scroll views. Test `RegisterValueChangedCallback` and `SetValueWithoutNotify` separately. An update that repaints a value should only trigger a callback when your game expects one.

World-space panels receive mapped rays and pokes. Check the panel transform, event camera and the element’s picking mode before changing hit tolerances. Runtime UI Toolkit uses a portable subset of layout and style rules. Custom drawing, arbitrary USS, vector images and deeply nested dynamic documents require inspection. See the [world controls replay](/reports/xr-ui-input.json) and [existing rig guide](Rig.md).

## Further reading

[Unity XR Poke Interactor 3.7](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-poke-interactor.html) · [Poke interactions with uGUI](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/poke-interactions-with-ugui-objects.html) · [Hand rig setup](Hands.md)
