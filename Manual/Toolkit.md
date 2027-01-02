# UI Toolkit

Make a custom control with ordinary C# and a UIDocument. In Sky Dial, each hand turns a separate instrument. The game paints its own needles and binds a shared score to a progress bar.

For UXML forms, editable fields, ListView, USS themes and style animations, open [Ferry Desk](Forms.md).

For a panel with inventory slots, [make a grid](Elements.md), then [bind a localized caption](Elements.md#localize-a-label). For editable lists and numeric fields, start with [Ferry Desk](Forms.md).

## Play Sky Dial

Drag each needle into its matching arc. You can move one at a time, or use two fingers on a touchscreen. Let go when both say **SYNC** and the center light will fill. Complete all three pairs.

The browser runs the [sample’s C# export](https://polyspecs.dev/samples/sky-dial/) and draws its generated triangles in a canvas. The numbers beneath each dial show the current angle and the goal. **Watch test run** starts a fresh game and replays the same input script used in Lens Studio. The replay crosses both hands, loses one pointer, uses two pokes and finishes with one hand. It pauses between links and resets at the end.

This view uses browser fonts and a flat color renderer. Use Simulator to judge text, depth, physical scale and the whole Lens rendering path.

## Open the scene in Unity

1. Download [PolySpecs Arcade](Arcade.md). Open **Assets / PolySpecs Arcade / Sky Dial / Sky Dial.unity**. In a project with the three packages installed, **Tools / PolySpecs / Samples / Sky Dial** creates a copy.
2. Set the Game view to **16:10**. Select **Sky Dial**. Its UIDocument uses **Observatory** Panel Settings. The stage is 960 × 600 panel units. The script creates the tree in `OnEnable` and removes it in `OnDisable`. An empty source UXML field is expected here.
3. Enter Play Mode and drag a needle. Move the mouse over the other instrument before releasing. The first dial should still respond. Check the score, press Reset and stop Play Mode.
4. On the main camera, leave the [Game Screen width](Panels.md#put-the-panel-within-reach) at **0**. Build the scene in standalone mode. Open the generated project and run **Simulator**. For a direct poke, approach from in front of the panel, cross the surface and withdraw. Check all four corners before moving the screen closer.

![The Sky Dial Game view in Unity Play Mode. The mint and gold instruments share one UIDocument.](../docs/public/images/sky-unity.png)

## Poke a world-space document

Use one `UIDocument` and two buttons to check the full route from the interactor to the target. The [Keycap setup](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Keycap/Editor/KeycapExport.cs) creates a 400 × 200 panel at 1,000 pixels per unit. It measures 40 × 20 cm at a game scale of 100 centimeters per unit.

1. Choose **World Space** on the document’s Panel Settings. Enable automatic collider updates. If you use an `XRPokeFilter` with that collider, enable the filter after the first layout so it can resolve the collider.
2. Add `XRUIToolkitManager` beside `XRInteractionManager`. Enable XR input on the EventSystem’s `XRUIInputModule`. This setup uses `PanelInputConfiguration` with **Panel Input Redirection** set to **Never**.
3. Put an `XRSimpleInteractable` and `XRPokeFilter` on the document host. Assign the interactable on the filter. Enable **UI Interaction** on the `XRPokeInteractor`. Verify the physics layer and the panel’s input mask.
4. Subscribe to `uiHoverEntered` on the interactor and inspect `uiDocument` and `visualElement` in the callback. Press one button, move toward the second and withdraw. Compare the selected interactable, the hovered element and the button that received the click.
5. For a missed press, check both the hit on the document collider and the panel coordinates. Screen pointer settings alone cannot disable the independent tracked pointer. To stop UI submission by one hand, disable **UI Interaction** on its interactor.

The [signed run](../Validation/simulator/keycap.json) compares 79 updates with [Unity’s player](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Keycap/Runtime/KeycapTrial.cs). It checks filter activation, a foreground collider, masks, distance changes, event ownership and withdrawal. It uses generated poses. Retest tracking loss and reacquisition on the glasses.

## Capture one pointer per control

Register callbacks on the element that should own the drag. Labels and decorations use `PickingMode.Ignore` so they cannot steal the hit. Keep `evt.pointerId` for the whole drag. A hovered element can change while the captured element still owns the gesture.

On Sky Dial’s projected panel, each hand keeps its tracked pointer ID when it moves between a ray and a poke. A touchscreen contact gets a separate ID. Use the ID from the UI Toolkit callback when you call `CapturePointer` or `ReleasePointer`. The [uGUI touch replay](Input.md#follow-a-drag-through-ugui) shows why a touch ID from another input API can be different.

```csharp
// Inside SkyDial.Dial, a VisualElement subclass.
void Begin(PointerDownEvent evt)
{
    if (locked || owner >= 0 || evt.button != 0) return;
    owner = evt.pointerId;
    captures++;
    this.CapturePointer(owner);
    Focus();
    Aim(evt.localPosition);
    evt.StopPropagation();
}

void Drag(PointerMoveEvent evt)
{
    if (evt.pointerId == owner && !locked) Aim(evt.localPosition);
}
```

- **Enter and leave** adjust the glow. A second pointer can hover while the first owns a drag.
- **Up** samples the last position and releases that pointer. **Cancel** releases without committing another position. **Capture out** clears a stale owner if another element takes over. A lost hand must never count as a click on Reset.
- **Coordinates** are local to the receiving element, with positive Y down. The dial uses `Atan2` about its center. The panel adapter handles the conversion from the game camera’s bottom-left viewport.
- **Propagation** can run through parents in the trickle and bubble phases. Use `target` to inspect the original hit and `currentTarget` to identify the element receiving the callback. Check which events bubble before moving a handler to a parent.

Compare [PointerCaptureHelper in PolySpecs](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-pointercapturehelper) with [Unity’s pointer capture reference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.PointerCaptureHelper.html). The [world-space UI run](../Validation/simulator/xr-ui-input.json) exercises the XRI example. For Canvas buttons, use [Poke and Unity UI](UI.md).

## Navigate without a pointer

Give the initial control focus and bind Move, Submit and Cancel in the Input System UI module. Use [navigation events](https://docs.unity3d.com/6000.0/Documentation/Manual/UIE-Navigation-Events.html) on a modal to keep movement inside the dialog. Test the return path after closing it.

1. Move across a disabled item, then move between rows. Check where focus lands. Explicit tab order controls sequential traversal. Spatial navigation also depends on the layout.
2. Edit a slider and continue past its limit. Check the next control's focus and confirm that one Submit produces one action. Compare [Wayfinding](../Validation/simulator/wayfinding.json).
3. Switch to a pointer, drag outside the element and release. Try a second drag and cancel it. [Card Drag](../Validation/simulator/carddrag.json) checks the event sequence. For a scroll view, prevent the default wheel action if the child consumes that turn.

## Bind the score

Give the stage one data source. Descendants inherit it, so changing the flight updates both the hint and the progress bar. These excerpts use `Unity.Properties` and `UnityEngine.UIElements`.

```csharp
static DataBinding ToTarget(string path) => new DataBinding
{
    bindingMode = BindingMode.ToTarget,
    dataSourcePath = new PropertyPath(path)
};

// In OnEnable, after creating the controls
// stage.dataSource = flight;
// message.SetBinding("text", ToTarget(nameof(Flight.status)));
// progress.SetBinding("value", ToTarget(nameof(Flight.links)));
```

| Mode | Where to use it |
| --- | --- |
| `ToTarget` | Update a label or indicator from a game value. |
| `ToSource` | Write a change from an editable control to a writable field or property. |
| `TwoWay` | Initialize a control from the source and allow edits to flow back. Check that its siblings update after an edit. |
| `ToTargetOnce` | Take an initial value. Mark the binding dirty when it should read again. |

The compiler records public instance fields and properties explicitly marked `[CreateProperty]` on reachable game types. `[DontCreateProperty]` excludes a member. Make the source type reachable from the exported code. For a nested source, set `panel.dataSourcePath` to `new PropertyPath("channels[1]")` and bind a child to `"Level"`. Test a source replacement and an empty list as well as the normal case.

The runtime also handles selected converter groups, property-change notifications, view hashes and update triggers. A model using both a view hash and notifications must update its hash and signal the changed property. Keep getters free of side effects. The [42-update comparison](../Validation/simulator/views.json) checks 630 values against Unity, including manual updates and edits through a control.

For a two-way binding, change one field through the panel, detach the panel, update the model and attach it again. Check that each edit reaches the other controls once. The [loadout example](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/StashTrial.cs) uses a view hash and change notifications on the same model. [Compare its 21 snapshots](../Validation/simulator/stash.json), including an update with notifications suppressed.

Use the [UIElements binding table](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-databinding), [Unity.Properties table](https://polyspecs.dev/bindings/unity-properties/#type-unity-properties-propertypath) and [Unity runtime binding manual](https://docs.unity3d.com/6000.7/Documentation/Manual/UIE-runtime-binding.html) together.

For a two-way binding, register both conversion directions and test what happens when a conversion fails. [Cargo List](../Validation/simulator/cargolist.json) exercises converter groups and view updates. For a long ListView, make the binding callback replace all state on a recycled row. Clear old listeners when unbinding. [Team List](../Validation/simulator/teamlist.json) updates an offscreen selection, scrolls back and then shortens the source.

## Navigate an inventory panel

Test focus with a keyboard first. Then run the same actions with the [hand rig](Hands.md) and watch where focus returns after a popup closes. Each of these checks has a short C# example.

| Interaction | What to check |
| --- | --- |
| [Tabs and button groups](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Cabinet/Runtime/CabinetTrial.cs) | Select a tab, move focus into its contents, then switch tabs. Check the active header and the focused button after each change. |
| [Drag a list row](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Rucksack/Runtime/RucksackTrial.cs) | Use simple reorder mode. Start below the drag threshold, cross it, move over a second list and drop. Verify both lists and selection. Repeat with a cancelled drag. |
| [Split panes](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Jointer/Runtime/JointerTrial.cs) | Collapse and reopen a pane. Check the divider, visible content and help action. |
| [Nested documents](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Marquetry/Runtime/MarquetryTrial.cs) | Reparent a child document and check drawing order and element queries before and after the move. |
| [Dropdown menus](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Dovetail/Runtime/DovetailTrial.cs) | Navigate past a disabled action. Cancel once, then reopen the menu and choose an enabled action. Count callbacks. |

Measure the panel on the target display. A callback can succeed even when a narrow label clips or an overlapping element obscures the feedback.

## Keep a leaderboard sorted

Add a `MultiColumnListView` in UI Builder and give the lap time column the name `time`. Set the collection's sorting mode to **Default** for built-in sorting. Use the source index in the cell callback and compare numeric times. Sorting the formatted text would put 100 seconds ahead of 20.

```csharp
using UnityEngine.UIElements;

public static class LapTable
{
    public static void Show(MultiColumnListView board, int[] seconds)
    {
        var time = board.columns["time"];
        time.makeCell = () => new Label();
        time.bindCell = (cell, row) => ((Label)cell).text = seconds[row] + " s";
        time.unbindCell = (cell, row) => ((Label)cell).text = "";
        time.comparison = (a, b) => seconds[a].CompareTo(seconds[b]);
        board.itemsSource = seconds;
        board.Rebuild();
    }
}
```

Click the header twice and scroll off the first page and back. Check that the fastest lap moves between the first and last positions. When recording a selection across a sort, store a stable item ID. For a tree, use the item's ID when calling `ExpandItem` or `CollapseItem`. A visible row index can change as teams open and close.

The [Menus client](../Validation/Runtime/MenusTrial.cs) checks element queries, cell reuse, both sort directions, column order and a team tree. Its [100 checks](../Validation/simulator/menus.json) cover the recorded data and callbacks. Compare headers, clipping and text layout separately in the Simulator.

## Match the panel to the display

Use **Constant Pixel Size** with **Scale** set to **1** for a pixel-for-pixel comparison. For a responsive HUD, choose **Scale With Screen Size** and set the reference resolution to the size you used to lay out the controls.

With **Constant Physical Size**, the panel uses the display density. When `Screen.dpi` returns zero, as it does in the standalone Lens, Unity uses [Fallback DPI](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.PanelSettings-fallbackDpi.html). At scale 1, equal **Fallback DPI** and **Reference DPI** give one pixel per panel unit on that display.

Check the width of a control at two densities. With a 255 DPI reference and a 96 DPI fallback, 210 panel units cover about 79 pixels. The rounded layout width can read back as 209.84375 units. Use [RuntimePanelUtils.ScreenToPanel](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.RuntimePanelUtils.ScreenToPanel.html) to convert a pointer into panel coordinates before hit testing. For a panel on a mesh, use the mapping below.

### Measure a label before it clips

Choose `WhiteSpace.Normal` to wrap a sentence or `WhiteSpace.NoWrap` to keep it on one line. Both collapse runs of ordinary spaces in advanced text. Use `WhiteSpace.Pre` to keep indentation or `WhiteSpace.PreWrap` to preserve spaces while wrapping. An editable field keeps the spaces the player types.

For a short menu, set the label’s width, set `overflow` to `Hidden` and choose `TextOverflow.Ellipsis`. Compare the first and last visible characters at the narrowest panel width. When tracking is negative, a [truncated label](../Validation/Players/Lazuli/Runtime/LazuliTrial.cs) can measure one pixel wider. Selectable text keeps insertion positions in the underlying text. Check the [caret comparison](../Validation/Players/Heliodor/Runtime/HeliodorTrial.cs) and the [spacing cases](../Validation/Players/Citrine/Runtime/CitrineTrial.cs) when positioning a custom selection overlay.

### Check a text shadow

Use a font with an embeddable source face. For a USS rule such as `text-shadow: 1px 2px 2px rgba(0, 0, 0, 0.6);`, check the offset, edge softness and opacity on a bright background. Fade the parent panel and watch for a dark fringe between letters. PolySpecs draws the shadow behind the whole run and limits the blur to the space available around each glyph in the distance field.

If [PS147](https://polyspecs.dev/diagnostics/#PS147) names a fallback typeface, inspect the label inside the item template. A style set on the main document may be missing when the template is measured separately. Compare the populated list in Preview before editing the font or reducing the blur.

## Display a panel on a mesh

Assign a RenderTexture to `PanelSettings.targetTexture` and use that texture on the display material. When a panel moves to a new texture, verify the scale mode and input mapping against the new resolution. Use separate Panel Settings assets for displays that need independent targets.

[Billboard](../Validation/Runtime/Clients/BillboardTrial.cs) swaps two live targets and compares pixels, point mapping and picked elements in the [same run](../Validation/simulator/billboard.json). [Insignia](../Validation/simulator/insignia.json) checks panel colors. These comparisons sample selected pixels.

## Shade a panel

Give a fuel gauge its own material settings without changing every gauge that uses the same material asset. Choose a Shader Graph for UI Toolkit and expose a float with the reference name `_MeterValue`. Use that value to place the edge of the fill. Give the element a nonzero size and a white background so the panel has geometry to shade.

```csharp
using UnityEngine;
using UnityEngine.UIElements;

static void SetFuel(VisualElement gauge, Material material, float fraction)
{
    var definition = new MaterialDefinition(material);
    definition.SetFloat("_MeterValue", Mathf.Clamp01(fraction));
    gauge.style.unityMaterial = definition;
}
```

Call `SetFuel` at 0, 0.5 and 1. Check the fill edge and opacity against a contrasting background. Read `gauge.resolvedStyle.unityMaterial.material` after the panel updates to confirm which material won. If the gauge changes size, update any size property your graph uses.

The [UI shader comparison](../Validation/simulator/pigment.json) uses Unity’s sample materials, a button and a meter. It checks assignments, layout and sampled colors during pointer and value changes. Check text and SVG gradients separately. [PS518](https://polyspecs.dev/diagnostics/#PS518) identifies a custom shader branch for geometry that keeps its own material. For a translucent panel that reads scene color, enable **Opaque Texture** on the primary game camera or URP asset. [PS519](https://polyspecs.dev/diagnostics/#PS519) describes which surfaces the panel can sample.

## Compare panel filters

Use `style.filter` to change the element and its children. Use `style.backdropFilter` to change the part of the panel already drawn behind it. In the recordings below, switch between the Unity player and the Lens Studio Simulator. Choose **Difference** to isolate changed colors.

Both recordings sample 390 points on a 128 × 80 render texture. Coordinates start at the upper left. The four values are red, green, blue and alpha, each from 0 to 255. **Δ** is the largest channel difference at the selected point. A difference of one still counts as a mismatch.

### Blur the background of a menu

Place the menu after the background in the same visual tree. Give it a translucent fill so you can see the backdrop. This example uses `UnityEngine.UIElements` and `System.Collections.Generic`.

```csharp
static void SetGlass(VisualElement menu, bool enabled)
{
    if (!enabled)
    {
        menu.style.backdropFilter = StyleKeyword.Null;
        return;
    }
    var blur = new FilterFunction(FilterFunctionType.Blur);
    blur.AddParameter(new FilterParameter(4f));
    menu.style.backdropFilter = new StyleList<FilterFunction>(
        new System.Collections.Generic.List<FilterFunction> { blur });
}
```

Choose **Built-in filters → Backdrop** and inspect the color boundary. Move the menu, then clear the inline value and check which stylesheet rule takes over. For a custom material, check the parameter types, binding order and pass index. An incompatible parameter can leave the material default in place. PolySpecs translates a subset of filter shader expressions. Review diagnostics before testing the build.

[Built-in filter source](../Validation/Players/Scrim/Runtime/ScrimTrial.cs) · [Custom filter source](../Validation/Players/Damask/Runtime/DamaskTrial.cs) · [Inspect differences](Performance.md#inspect-differences)

## Draw on demand

Subscribe once to `generateVisualContent`. Keep the geometry local to the element. Use `MarkDirtyRepaint()` after changing a value that affects the art. Sky Dial keeps the stars in their own element so moving a needle does not redraw every star.

```csharp
static void Disk(Painter2D p, Vector2 center, float radius, Color color)
{
    p.BeginPath();
    p.Arc(center, radius, 0, 360);
    p.ClosePath();
    p.fillColor = color;
    p.Fill();
}
```

Get `p` from `context.painter2D` inside the callback. Each independent shape starts with `BeginPath`. Use lines, arcs or Bézier curves to build the path, set the fill or stroke and draw it. Nonzero and odd-even fills handle holes differently. Check sharp corners and translucent strokes at the actual display size.

For custom triangles, use `MeshGenerationContext.Allocate` and fill the declared counts exactly. Choose sequential writes or a complete vertex and index array. Keep indices inside the allocation. A batch is limited to 65,535 vertices. Repeated texture switches, very large paths and expensive fills also have limits. Split complex art before reaching them. Do not keep the painter or mesh writer after the callback returns.

See [Painter2D](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-painter2d), [MeshGenerationContext](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-meshgenerationcontext) and [Unity’s guide to drawing 2D content](https://docs.unity3d.com/6000.7/Documentation/Manual/UIE-generate-2d-visual-content.html).

![The completed game in Lens Studio Simulator. The bound score reads 3 / 3 and both needles are in their target arcs.](../docs/public/images/sky-win.jpg)

### Reuse an icon

For a shape that appears on several controls, use a detached painter to build one in-memory `VectorImage`. Keep the image alive while the controls use it. The example uses the `Disk` helper above.

```csharp
static VectorImage MakeBadge(Color color)
{
    var icon = ScriptableObject.CreateInstance<VectorImage>();
    using (var painter = new Painter2D())
    {
        Disk(painter, new Vector2(12, 12), 10, color);
        if (painter.SaveToVectorImage(icon))
            return icon;
    }
    UnityEngine.Object.Destroy(icon);
    throw new System.InvalidOperationException("Could not draw the badge.");
}

static void DrawBadge(MeshGenerationContext context, VectorImage icon)
{
    context.DrawVectorImage(icon, new Vector2(4, 4), Angle.Degrees(0), Vector2.one);
}
```

Create the badge once when the panel opens. Call `DrawBadge` from `generateVisualContent`. When the panel closes, unregister the callback and destroy the image you created. A detached painter also supports `Clear()` between shapes. Keep `Clear` and `SaveToVectorImage` off the painter Unity lends to the callback.

[Compare an imported icon and a runtime badge](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Cartouche/Runtime/CartoucheTrial.cs) side by side. Check texture fills, gradients and antialiased edges over the intended background. These can differ from Unity even when the path and the image bounds agree.

## Animate a menu

Give the cover an initial opacity and attach it to a panel. Wait until a frame has rendered before changing the target. Unity needs a previous style to animate from. For a menu that starts covered, put the following rule on an element named `Cover` and set its picking mode to **Ignore** if touches should reach the controls underneath.

```css
#Cover {
    opacity: 1;
    transition: opacity 300ms ease-in-out;
}
```

Add this component next to the `UIDocument`. It listens for completion of the cover’s own opacity transition. Checking the target and property keeps a child’s color change from triggering the same action.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.UIElements;

public sealed class MenuReveal : MonoBehaviour
{
    VisualElement cover;

    IEnumerator Start()
    {
        cover = GetComponent<UIDocument>().rootVisualElement.Q("Cover");
        cover.RegisterCallback<TransitionEndEvent>(OnReveal);
        yield return null;
        yield return null;
        cover.style.opacity = 0;
    }

    void OnReveal(TransitionEndEvent evt)
    {
        if (evt.target == cover && evt.stylePropertyNames.Contains("opacity"))
            Debug.Log("Menu visible");
    }

    void OnDestroy()
    {
        cover?.UnregisterCallback<TransitionEndEvent>(OnReveal);
    }
}
```

Read `style.opacity.value` for the scripted target and `resolvedStyle.opacity` for the animated value. A reversal can cancel the outgoing transition and shorten the return. Code that waits for completion should handle cancellation, an unchanged target and a zero duration with no delay. These cases can leave a callback waiting indefinitely.

PolySpecs reads [USS transitions](https://docs.unity3d.com/6000.7/Documentation/Manual/UIE-Transitions.html) and C# timing lists for supported properties. The [transition comparison](../Validation/simulator/transition.json) checks a scripted fade, a reversal, and a class change that animates opacity and background color. Compare the [Unity event lifecycle](https://docs.unity3d.com/6000.7/Documentation/Manual/UIE-Transition-Events.html) when debugging. Test changes between percentages and pixels, unsupported selectors and layout-dependent sizes in the target scene. PS195 identifies declarations that the exporter could not translate.

## Check a project before shipping

| Symptom | First check |
| --- | --- |
| The document is absent in object preview | Build a standalone Lens. Check the panel settings and the root’s dimensions. |
| A colored square appears behind a dial | Inspect the element’s background and inherited style. Registering a pointer listener alone should leave it transparent. |
| Labels lag behind the model | Check the source instance, exact path, update trigger and property visibility. Use a converter for incompatible source and target types. |
| A pointer stops at a child label | Check picking mode, pointer capture and cancellation. Temporarily record the pointer ID on down, up and capture out. |
| A corner is missing | Check PS318, aspect and screen width. Start with automatic sizing, then test the smallest intended distance. |

Measured UXML and a subset of runtime styles and controls are supported. Recheck stylesheet changes, font metrics, complex flex layout, custom UXML factories, clipping and nested scrolling. [Runtime vector images](#reuse-an-icon) stay in memory. Writing a Unity asset to disk and arbitrary shader effects fall outside this path. The [three-component drawing comparison](Projects.md#compare-a-custom-panel) measures one panel. See the [signed Sky Dial trace](../Validation/simulator/sky-trace.json) and [package install run](../Validation/simulator/kit-sky.json) for separate tests. Physical Sky Dial poke comfort and performance remain unverified.
