# Forms and lists

Build a ticket desk with UI Toolkit. The same C# script handles text entry, scrolls a list of sailings and changes the panel’s theme in Unity and a standalone Lens.

## Play Ferry Desk

Read the booking at the top left. Enter **Mia** and **2**, choose **08:30 Cedar** and press **Issue pass**. Use **Later** to find the next boat. Try a wrong stop to check the feedback. Finish all three bookings and choose **New shift**.

[Play in the browser](https://polyspecs.dev/forms/#play-ferry-desk) or [open the sample](https://polyspecs.dev/samples/ferry-desk/). **Watch test run** replays the simulator inputs, including two incorrect bookings. The browser runs the exported game with a local keyboard adapter. Use the fictional names on the tickets.

## Open the scene

1. In [PolySpecs Arcade](Arcade.md), open **Assets / PolySpecs Arcade / Ferry Desk / Ferry Desk.unity**. In an existing project with the samples package, choose **Tools / PolySpecs / Samples / Ferry Desk**.
2. Set the Game view to **18:11**. Select **Ferry Desk**. The UIDocument uses the **Service** panel settings, a 1080 × 660 reference resolution and [FerryDesk.uxml](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/FerryDesk/FerryDesk.uxml).
3. Enter Play Mode. Drag the list, try its scroll arrows and toggle **Day**. The current booking and selection should stay in place.
4. Exit Play Mode. In [Build and Preview](Build.md), choose **Standalone game**. Run **Analyze**, review PS146, then build the SPK and open the project in Lens Studio. Start **Simulator**.

![Unity Play Mode. Ferry Desk starts with one passenger field, a seat count and five visible departures.](../docs/public/images/ferry-unity.png)

Select **Passenger** by ray or poke. Use the preview keyboard and press Return. **Seats** takes a number. Fully withdraw a poking finger before pressing again. Compare the text, selected row and button states. The Lens uses its own fonts and scrollbar appearance.

![Lens Studio Simulator. The first booking and schedule are visible on the game camera.](../docs/public/images/ferry-start.jpg)

## Read a field

Query the field once when the document is enabled. Remove callbacks when it is disabled. This example assumes a UIDocument with elements named **Passenger** and **Selected**.

```csharp
using UnityEngine;
using UnityEngine.UIElements;

public sealed class PassengerCard : MonoBehaviour
{
    TextField passenger;
    Label selected;

    void OnEnable()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        passenger = root.Q<TextField>("Passenger");
        selected = root.Q<Label>("Selected");
        passenger.maxLength = 8;
        passenger.textEdition.placeholder = "Name";
        passenger.RegisterValueChangedCallback(Changed);
    }

    void Changed(ChangeEvent<string> change)
    {
        selected.text = change.newValue.Trim();
    }

    void OnDisable()
    {
        if (passenger != null)
            passenger.UnregisterValueChangedCallback(Changed);
    }
}
```

- Use `SetValueWithoutNotify` to clear a field without triggering another booking. With `isDelayed` set, read the committed `value` after submission or focus loss. During editing, `text` can differ from the value.
- Use `IntegerField` for seat counts. Signed and unsigned 32-bit and 64-bit fields, `FloatField` and `DoubleField` have distinct value types. Test signs, decimal input and formatting on your target keyboard.
- Only one field owns the keyboard. Test changing focus and disabling the active field. Use short single-line text. Verify composition, locale-specific number formats and caret spacing separately. Masking a field only changes its display. Keep sensitive data out of previews.

See [TextField in Unity](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.TextField.html) and [PolySpecs field bindings](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-textfield). For Canvas projects use [uGUI and TMP input](Text.md).

## Set an interval

Use `MinMaxSlider` for a single interval. Set `lowLimit` and `highLimit` to the bounds of the whole range. The change event carries a `Vector2` with the two selected ends. Drag a handle to change one end, or drag the middle to slide both together. To redraw from a saved value, call `SetValueWithoutNotify`. Test with a narrow interval near each edge, where the two handles can overlap.

## Reuse rows

Give a [ListView](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.ListView.html) a fixed row height, a factory and a bind callback. Each time a row becomes visible, replace all of its data. Keep selection on the list. A pooled row can represent a different sailing after a drag.

```csharp
// Inside OnEnable, given a ListView and a List<string> of departures.
routes.fixedItemHeight = 74;
routes.makeItem = () => new Label();
routes.bindItem = (row, i) => ((Label)row).text = departures[i];
routes.itemsSource = departures;

var view = routes.Q<ScrollView>();
view.verticalPageSize = routes.fixedItemHeight;
```

Use `RefreshItem(i)` after editing one entry and `RefreshItems()` after changing the collection. Release row-specific subscriptions in `unbindItem`. With AutoAssign, a row gets the collection as its data source and an indexed property path.

The [sample script](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/FerryDesk.cs) uses `view.verticalScroller.ScrollPageDown(5)` for **Later**. The large buttons and the small arrows share the same scroll position. Inspect [ScrollView](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.ScrollView.html) and the [standalone list calls](https://polyspecs.dev/bindings/unityengine-uielements/#type-uielements-listview).

Use fixed heights for predictable paging. Dynamic heights use estimates until a row has been bound. Keep the visible pool, including spare rows, within 256 elements. Check nested scrolling, custom row controls and drag behavior in Simulator. Test drag reordering and horizontal scrolling separately.

To let players add and remove rows, assign a mutable `List<T>` and set `showAddRemoveFooter` to true. Use `showFoldoutHeader` with `headerTitle` for a collapsible section. For an empty state, supply `makeNoneElement`. A resized array replaces the list’s `itemsSource`. Read it again before saving. A resized `List<T>` keeps its identity. Avoid editing the source again during an `itemsRemoved` callback. The original entries are still present while that callback runs.

## Change styles at runtime

The sample starts with [Dusk.uss](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/FerryDesk/Dusk.uss). **Day** adds [Daylight.uss](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/FerryDesk/Daylight.uss) to the root’s `styleSheets`. The ticket message switches its `reserved` class and fades in over 240 ms using `StyleValues` and `Easing.OutQuad`.

![Lens Studio Simulator game camera after all three bookings. Daylight is active and 14:30 Cedar remains selected.](../docs/public/images/ferry-win.jpg)

Prefer simple class, name and type selectors. Inline styles take precedence. Test `:hover`, `:active`, `:disabled` and `:focus` by moving between controls. PS146 flags a measured panel. PS195 names style declarations or selectors that need review. Compare dynamic changes as well as the first frame. See [USS transitions and cancellation](Toolkit.md#animate-a-menu), [animation bindings](https://polyspecs.dev/bindings/unityengine-uielements-experimental/) and [drawing and pointer capture](Toolkit.md).

## Read custom USS values

Put the variable on the container, then assign a custom property on the element whose callback reads it. Here the label uses the same ink as the dock.

```css
.bay { --paint: rgb(19, 114, 77); }
#Dock { --ink: var(--paint, #206447); }
```

Register the callback before adding the control to the panel. When you switch a class or change a style sheet, check the resolved value after layout.

```csharp
using UnityEngine;
using UnityEngine.UIElements;

public class Dock : VisualElement
{
    static readonly CustomStyleProperty<Color> Ink = new("--ink");
    readonly Label caption = new("Ready");

    public Dock()
    {
        name = "Dock";
        Add(caption);
        RegisterCallback<CustomStyleResolvedEvent>(e =>
        {
            if (e.target == this && e.customStyle.TryGetValue(Ink, out var tint))
                caption.style.color = tint;
        });
    }
}
```

Use a [typed custom property](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.CustomStyleProperty_1.html) matching the value. A child can use a variable through `var()` even when its own `customStyle` has no entry for that name. Use a fallback for an optional token.

For a flexible row, resize the panel until a child reaches its minimum or maximum width. The remaining children should redistribute the available space. Check that a clipped child stops receiving pointer events outside the clip. For a nine-slice background, verify that the corners keep their shape at the smallest size. PS460 and PS461 flag vector artwork that needs review.

## Check the result

| Test | What to compare |
| --- | --- |
| [Custom styles](../Validation/simulator/customstyles.json) | Six stages, event order, 90 style values and 144 layout values, with a [sample style sheet](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Fixtures/BannerLab/Palette.uss). |
| [Ferry Desk](../Validation/simulator/desk-trace.json) · [package installation](../Validation/simulator/kit-desk.json) | Five keyboard sessions, ray and poke, theme colors, three passes and a fresh shift. |
| [Text and number input](../Validation/simulator/entry.json) | Ten events including delayed commits and focus changes, using a helper from Unity’s Multiplayer Samples Bitesize. |
| [Departures](../Validation/simulator/manifest.json) | Seven elements for 144 entries, 15 binds and eight releases before paging. A ray and a poke move 64 pixels each way. |
| [Megacity Metro UI](../Validation/simulator/metro.json) | Four original components, 36 animation values, confirmation and timed dismissal. |

These are focused checks with scripted input. The form replay supplies deterministic keyboard events. Lens Studio’s preview keyboard also accepted the passenger name in a separate manual check. Confirm keyboard behavior, hand comfort and sustained frame rate [on glasses](Device.md).
