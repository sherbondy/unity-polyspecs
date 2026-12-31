# Poke and Unity UI

For controls authored with a UIDocument, see [UI Toolkit](Toolkit.md). For Canvas and 3D controls, start with **Hand Lab** for stock XR Poke Interactors, **Cloud Post** for uGUI controls, **[Beacon Atlas](Text.md)** for scrolling and text entry, or **Orbit Foundry** for collider-based 3D buttons. Each scene is editable.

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

Use `pressEventCamera` throughout a drag. The event camera under the pointer can change when a hand leaves the control. A true return value from [ScreenPointToLocalPointInRectangle](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/RectTransformUtility.ScreenPointToLocalPointInRectangle.html) means the ray hit the plane. Use `RectangleContainsScreenPoint` for an explicit bounds test. A screen-space overlay uses a null camera. A spatial panel should use its assigned camera.

The browser demo runs the translated [C# drag probe](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/Runtime/CanvasSpaceProbe.cs) against the exported transforms with a diagram for display. A [separate Lens Studio test](../Validation/simulator/canvas-space.json) reads the marker position from the native scene after a drag to **(110, 22)**. Test physical reach and tracking loss on glasses.

### Keep feedback visible

Set `Graphic.color` for the source color. `CrossFadeColor` and `CrossFadeAlpha` change a separate tint on `CanvasRenderer`. A Selectable can also animate the same tint, so give a custom pulse its own child Image. Set **Raycast Target** off on that Image.

```csharp
pulse.CrossFadeAlpha(0.25f, 0.12f, true);
float parentAlpha = pulse.canvasRenderer.GetInheritedAlpha();
float opacity = pulse.color.a * pulse.canvasRenderer.GetAlpha() * parentAlpha;
```

The last argument keeps this fade moving when gameplay is paused. An enabled CanvasGroup multiplies opacity. **Ignore Parent Groups** stops that multiplication above the group. A disabled canvas, renderer culling or rectangular clipping can still hide the result. Transparent UI may still intercept input. Disable **Blocks Raycasts** or **Raycast Target** to let a hand pass through. [Inspect the renderer checks](../Validation/simulator/graphics.json).

## Compare Unity UI renders

Drag the yellow line to compare Unity’s mobile URP output on the left with Lens Studio Simulator on the right. Use the arrow keys for small adjustments. Try **Tint** with **Linear transparency** off and on. **Nest** and **Move** show how a mask changes when a game moves its children to a different panel.

The six pairs are offscreen camera captures at 768 × 576. Coverage counts a pixel if any RGB channel differs from the background by more than two levels. The measurement includes the union of both foregrounds, so a missing shape counts against the result. The two text rows report their first and last visible horizontal pixels separately. Lens Studio font metrics differ from Unity’s.

Across the first three views, all **94,578** foreground pixels had matching coverage. Mean absolute RGB error on an 8-bit scale measured **0.06** with linear transparency and **16.66** with default blending. Across the three mask views, **166,828** foreground pixels had matching coverage. Their shape colors matched exactly with linear transparency enabled. These comparisons cover the illustrated cases. They exclude stereoscopic display effects and device performance.

### Animate a radial control

Assign an atlas sprite and set **Image Type** to **Filled**. Keep an unfilled background as the raycast target if the control needs to remain interactive at zero. Turn off **Raycast Target** on the fill. This script preserves the source artwork as the visible area changes.

```csharp
using UnityEngine;
using UnityEngine.UI;

public sealed class HoldProgress : MonoBehaviour
{
    public Image progress;

    void Awake()
    {
        progress.type = Image.Type.Filled;
        progress.fillMethod = Image.FillMethod.Radial360;
        progress.fillOrigin = (int)Image.Origin360.Bottom;
        progress.fillClockwise = true;
        progress.fillAmount = 0;
    }

    public void SetProgress(float fraction)
    {
        progress.fillAmount = Mathf.Clamp01(fraction);
    }
}
```

Set the fill method before its origin. A method change resets the origin. Connect a Slider’s **On Value Changed** to the dynamic float overload of **SetProgress** to test it. A [Unity mesh comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/pictures.test.mjs) checks 1,071 combinations of fill, orientation, aspect, border and size against 37,485 sample points. [Inspect the signed control test](../Validation/simulator/pictures.json).

| Graphic | What to check |
| --- | --- |
| Simple | Toggle **Preserve Aspect** or **Use Sprite Mesh**. Compare the pivot and empty margin after resizing. |
| Filled | Try Horizontal, Vertical, Radial 90, 180 and 360 in both directions. A zero fill should leave no triangles. |
| Sliced | Specify the sprite border. Turn **Fill Center** off to create a frame. Test at the smallest supported panel size. |
| Tiled | Adjust **Pixels Per Unit Multiplier**. Extreme repeats use coarser tiles to stay below 65,000 vertices. |
| RawImage | Edit `uvRect`, then call `SetNativeSize()`. The size uses the source texture dimensions and the UV span. |

For a nonrectangular hit area, set `image.alphaHitTestMinimumThreshold = 0.3f` on an Image with a readable sprite. The build can include a compressed alpha plane. Check its cost in the size report. PS232 means the source texture could not supply a usable plane, for example if **Read/Write** was off or the source exceeded 16,777,216 pixels. Ray and poke fall back to the rectangle. The [input test](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/pictures.test.mjs) checks both paths against 7,904 Unity queries. A partial fill alone does not trim the hit area.

Use **Advanced settings / Linear transparency** for a closer match in a linear project. [Check the cost of additional render passes](Rendering.md#compare-lit-materials) before using it on large translucent panels. See [Unity Image](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/api/UnityEngine.UI.Image.html) for the source settings.

### Make focus and contact distinct

Start with [Selectable transitions](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/manual/script-SelectableTransition.html). Set **Transition** to **Sprite Swap** and assign separate Highlighted, Pressed, Selected and Disabled sprites. With **Animation**, keep the Animator next to the Selectable and match each trigger name to the controller. Animate `Image.fillAmount` or the sprite reference for a visible change. Release one hand while the other stays down. The second press should remain visible. A selected control can stay selected after hover ends.

The [transition replay](../Validation/simulator/transitions.json) follows the authored controller through 20 states with a ray and a tracked XRPokeInteractor. It checks the native image updates and the compiled controller. A controller must still fit the supported [animation subset](Compatibility.md).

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

PolySpecs calls `OnGUI` several times per frame. With `useGUILayout` enabled, a layout pass precedes each input or repaint pass. Keep control calls in the same order across passes so a press, drag and release reach the same control. Advance timers in `Update`. Run button actions only when `GUI.Button` returns true.

Use labels, boxes, buttons, toggles, toolbars, sliders and text fields inside fixed rectangles or layout groups. Check [layout and scrolling](../Validation/simulator/sheetgui.json) at your target aspect ratio. **PS231** flags possible differences in font measurements, skin appearance, overlapping windows and event timing. Editor GUI APIs are unavailable in a Lens.

The [control replay](../Validation/simulator/immediate.json) checks button release, dragging and text edits. Use a world-space Canvas for XRI interactor filters.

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

A dropdown can also create a Canvas at runtime. Keep its [Tracked Device Graphic Raycaster](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/tracked-device-graphic-raycaster.html) enabled on the open list. A cloned raycaster uses its new Canvas and keeps the blocking mask, trigger policy and occlusion options. Test the expanded list with a pointer on either side of a blocker. A disabled raycaster should stop contributing hits immediately.

## Drive stock XRI poke

Create a separate `XRPokeInteractor` for each hand. Set **Handedness** to **Left** or **Right**. Select each object and run **Tools / PolySpecs / XR / Drive selected XR Poke Interactor**. Check **UI Interaction** on each interactor intended to press UI. A second interactor submitting the same hand can cause duplicate clicks.

With **Click UI On Down** enabled, check the action at contact. Otherwise check it on release. Approach from the front and withdraw between activations. A missing index tip must cancel contact. [Trace a poke](Hands.md#trace-a-poke) to compare selection, the pointer press and the button click. Test your Canvas scale, orientation and masks in both modes.

The standalone build runs the installed XRI code for `XRPokeInteractor`, `TrackedDeviceGraphicRaycaster` and `XRUIInputModule`. The bridge supplies tracking poses, the Canvas hit geometry and the EventSystem. The [pointer test](../Validation/simulator/inkwell.json) exercises registration, hover, press, cancellation and drag. The [two-pointer test](../Validation/simulator/keystone.json) adds a ray and a poke on the same Canvas, 3D occlusion, a toggle, a slider and a disabled raycaster.

For custom picking, inspect the [raycaster comparison](../Validation/simulator/sightline.json). It runs subclasses of `BaseRaycaster`, `GraphicRaycaster` and `PhysicsRaycaster`. A clone must report its own event camera and sort priorities. After disabling or destroying a caster, check the results of `EventSystem.RaycastAll` for duplicate hits.

## Test both hands

Run **Hand Lab** and touch **Poke to count**. Hold still, withdraw and repeat. Each complete press should count once. Press the **Right UI** control to disable UI Interaction for that hand. The left finger should still work. The 3D Reset control stays available. Turn off estimates and bones to isolate joint markers.

![Hand Lab controls in the SPECS simulator](../docs/public/images/handlab-start.jpg)

## Test native controls

Open **Cloud Post**. Change a dropdown, drag the slider and toggle the lamps before dispatching an order. Compare the selected values, event order and handle movements in Unity and Lens Studio. A far ray can operate the same panel through a `SpecsInteractor` with UI enabled.

![Cloud Post in Unity with its world-space controls](../docs/public/images/post-unity.png)

The standalone UI path covers a subset of uGUI, including common Selectables and text. Check [feature coverage](Compatibility.md) and the [binding list](https://polyspecs.dev/bindings/) before depending on a particular member. Test complex layouts with the target game. Custom input modules and UI Toolkit panels need separate integration.

### Keep your dropdown template

Use the standard **Dropdown** or **TMP Dropdown**. Keep **Template** inactive and provide a Toggle row under its content object. Link the caption and item labels, then link their Images if the options have icons. The standalone path copies this hierarchy for each row, remaps its references and releases the list after its closing fade. A small row template keeps opening a long list inexpensive.

```csharp
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

public sealed class Routes : MonoBehaviour
{
    public Dropdown route;
    public Sprite pier;

    void Start()
    {
        route.ClearOptions();
        route.AddOptions(new List<Dropdown.OptionData>
        {
            new Dropdown.OptionData("Harbor"),
            new Dropdown.OptionData("Pier", pier)
        });
        route.SetValueWithoutNotify(1);
        route.options[1].text = "East pier";
        route.RefreshShownValue();
    }
}
```

Use `SetValueWithoutNotify` to restore a saved selection without running the gameplay listener. Call `RefreshShownValue` after editing an option in place. With TMP’s **Multi Select**, each option corresponds to a bit in the integer value. With **ToggleGroup**, leave **Allow Switch Off** unchecked to require a selection. Clicking the sole selected Toggle can send `true` again.

The [menu replay](../Validation/simulator/choices.json) checks 25 script conditions including a copy of an edited dropdown and a copy of that copy. It selects an option by poke, then combines, selects all and clears flags using both hands. Compare the [Unity test](../Validation/play-mode.json). Test custom row scripts, complex nested layouts and fonts independently. A missing or invalid template can use generic rows in the portable runtime.

## Check the ends of a slider

Grab the edge of the handle and move it slowly. The handle should keep the initial grab offset. Check **Direction**, **Whole Numbers** and **Navigation** before adjusting hit areas. For a Scrollbar, set a large handle size and check that the available travel shrinks. A second button press should leave the original drag alone.

Compare [Faders](../Validation/simulator/faders.json) for handle motion and [Placard](../Validation/simulator/placard.json) for a uGUI scoreboard that changes text, size and layout during play.

## Read a screen pointer

Move the yellow line or choose **Masked edge**. The inspector runs the exported C# test scene and queries the PolySpecs EventSystem. The result list shows every hit in dispatch order. The dashed rectangle marks a RectMask2D. The striped ribbon extends beyond its visible area.

**Center** starts over two graphics. Clear **Block raycasts on ribbon** to let the pointer through the CanvasGroup. Enable **Add physics blockers** to put a box and a tile in front. The scene enables the matching physics raycasters and sets the canvas to block behind either kind of collider.

Use [EventSystem.RaycastAll](https://polyspecs.dev/bindings/unityengine-eventsystems/#type-eventsystems-eventsystem--RaycastAll) for a pointer in Unity screen pixels. Add a **Graphic Raycaster** to the Canvas and assign its event camera for a world panel. To include collider hits, add a **Physics Raycaster** or **Physics 2D Raycaster** to the camera and check its event mask. A blocker can stop the UI ray even if no physics module reports the collider.

```csharp
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;

public sealed class ScreenPick : MonoBehaviour
{
    readonly List<RaycastResult> hits = new List<RaycastResult>();

    public GameObject FirstAt(Vector2 screenPoint)
    {
        var system = EventSystem.current;
        if (!system) return null;

        var data = new PointerEventData(system) { position = screenPoint };
        system.RaycastAll(data, hits);
        return hits.Count == 0 ? null : hits[0].gameObject;
    }
}
```

`RaycastAll` clears the list before it runs. Calling a single raycaster’s `Raycast` appends hits. Calling `Graphic.Raycast` checks eligibility through the filter chain. Test rectangle containment separately when bypassing a raycaster.

For a hand already interacting through XRI, use `PointerEventData.pointerCurrentRaycast` in the callback. Reprojecting a fingertip through the camera changes the origin and can pick the wrong surface. The screen query supports the listed built-in modules on a single display. Arbitrary raycasters, custom filters and a second reconstruction of a curved tracked ray are outside this path.

## Draw a custom graphic

Use a subclass of `Graphic` or `MaskableGraphic` with a **Canvas Renderer** and override `OnPopulateMesh(VertexHelper)`. Call `SetVerticesDirty` after changing a parameter that affects the mesh. The runtime rebuilds the local geometry when the rectangle changes and reuses the upload between changes.

```csharp
using UnityEngine;
using UnityEngine.UI;

[RequireComponent(typeof(CanvasRenderer))]
public sealed class Signal : MaskableGraphic
{
    protected override void OnPopulateMesh(VertexHelper mesh)
    {
        var r = GetPixelAdjustedRect();
        mesh.Clear();
        mesh.AddVert(new Vector3(r.xMin, r.yMin), color, Vector4.zero);
        mesh.AddVert(new Vector3(r.xMin, r.yMax), color, Vector4.zero);
        mesh.AddVert(new Vector3(r.xMax, r.center.y), Color.white, Vector4.zero);
        mesh.AddTriangle(0, 1, 2);
    }
}
```

The [installed SDK test](../Validation/simulator/kit-pick.json) compiles both examples directly from this guide. Its probe queries the center of **Signal**, disables the graphic’s Raycast Target, then queries the same point again. Only the first call should return the triangle.

If a mesh generator fills [Graphic.workerMesh](https://docs.unity3d.com/Packages/com.unity.ugui@2.0/api/UnityEngine.UI.Graphic.html), treat it as shared scratch space. Clear it before generating, copy the results to the supplied helper and keep any persistent geometry in a mesh you own. Clear the helper even when the new frame is empty. Use `SetMaterialDirty()` when a custom `mainTexture` changes.

The [meter implementation](../Validation/Runtime/Clients/KartMeter.cs) builds a segmented display. Its [comparison](../Validation/simulator/meters.json) checks indices, vertices, color changes and pixels in the target texture. See [reading a camera target](Cameras.md) if the measurement depends on the latest frame.

Check the [VertexHelper operations](https://polyspecs.dev/bindings/unityengine-ui/#type-ui-vertexhelper) before combining streams. In uGUI 2.7, `AddUIVertexStream` replaces each nonempty input independently. To keep your vertices and update only the triangles, pass a null vertex list and the new index list. A nonempty `AddUIVertexTriangleStream` replaces both lists. Keep the result under 65,000 vertices. A clipped triangle can produce more vertices.

Lens uses position, normal, UV0 and vertex color. The CPU helper also retains tangents and secondary UVs. In uGUI 2.7 it round trips `prevPosition` in UV channel 4. Custom materials, general mesh modifiers and overriding Unity’s built-in Image or Text mesh generation need separate adapters. See the [gradient, mask and raycast check](../Validation/simulator/deck.json) and [text effects](Text.md#size-a-runtime-label).

## Focus and selection

Use one enabled EventSystem. Hover shows what each hand can press. Selection is shared by both hands. For a keyboard field, selecting a different control ends editing. A scroll cancels the pending row click.

A standalone scene can read `EventSystem.current.currentSelectedGameObject`, call `Selectable.Select()`, or change focus with `SetSelectedGameObject`. The bridge dispatches `ISelectHandler`, `IDeselectHandler` and `IUpdateSelectedHandler`. Directional search supports automatic, horizontal, vertical and explicit links. For keyboard and gamepad focus, [connect an Input System UI Input Module](InputMenus.md#connect-the-actions). Use **Move**, **Submit** and **Cancel** from the UI map. The following script also lets a button advance focus explicitly.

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

A derived Button can handle pointer enter and exit, selection, and submit. Call the corresponding base method when the built-in transition or click should occur. The [menu test](Projects.md#test-a-menu-with-two-hands) checks suppressed and accepted submits separately.

Read [Scrolling and text input](Text.md) for nested rectangular masks, drag capture and the SPECS keyboard.

## Layout at runtime

Use Horizontal Layout Group, Vertical Layout Group or Grid Layout Group for a row, a column or a fixed-cell grid. A LayoutElement can supply minimum, preferred and flexible sizes. Set a Content Size Fitter on the appropriate axis only. Avoid asking a parent and its children to control the same dimension. Compare sibling reordering, stretching, padding, pivots and inactive items after changing a list. The [layout trial](../Validation/simulator/layout.json) exercises prefab insertion and reflow. See [Unity auto layout](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/manual/UIAutoLayout.html).

## UI Toolkit

Start with a UIDocument and Panel Settings. Use explicit element names so a script can find controls through `rootVisualElement.Q<T>()`. The bridge measures the authored tree and maps supported text, images, buttons, sliders, toggles, dropdowns and scroll views. Open [Ferry Desk](Forms.md) to try text and numeric fields, reusable list rows and theme changes. Test `RegisterValueChangedCallback` and `SetValueWithoutNotify` separately. An update that repaints a value should only trigger a callback when your game expects one.

World-space panels receive mapped rays and pokes. Check the panel transform, event camera and the element’s picking mode before changing hit tolerances. For [pointer capture, runtime data binding and custom drawing](Toolkit.md), open Sky Dial. Recheck USS changes, vector assets and nested layout after export. See the [world controls replay](../Validation/simulator/xr-ui-input.json) and [existing rig guide](Rig.md).

## Further reading

[Unity XR Poke Interactor 3.7](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-poke-interactor.html) · [Poke interactions with uGUI](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/poke-interactions-with-ugui-objects.html) · [Hand rig setup](Hands.md)
