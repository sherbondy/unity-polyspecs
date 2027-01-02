# Build a responsive inventory

Use a UI Toolkit grid for items that occupy different numbers of slots. A card can span two rows, keep a fixed width or take the space left by its neighbors. The same UIDocument can contain your own fields, localized labels and progress bars.

## Inspect the grid

Choose a card, then switch to **Mixed widths**. Watch B grow and D move to the last column. The diagram uses rectangles recorded in the Unity player and Lens Studio. Each reading gives the width and height followed by the position of the top left corner in panel points.

The first layout has three equal columns, two 6 pt gaps and a total width of 360 pt. That gives each column 116 pt. A card spanning two columns includes one gap, so B is 238 pt wide. In the second layout the first two columns measure 160 and 98 pt. B grows to 264 pt.

## Make the panel

1. In a Unity 6.7 project, create a **UI Toolkit / UI Document**. Assign a Panel Settings asset and a Visual Tree Asset with an empty root. For a camera-based game, choose [Game view on screen](Panels.md#use-a-perspective-camera).
2. Save this script as `InventoryGrid.cs`. Add it to the same GameObject. Enter Play Mode. You should see the five lettered slots.
3. [Build a standalone Lens](Build.md). Open it in Lens Studio. Confirm that the two wide buttons and the tall one are selectable near their edges. Press each button once. The letter should acquire a check mark.

```csharp
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

[RequireComponent(typeof(UIDocument))]
public class InventoryGrid : MonoBehaviour
{
    VisualElement grid;

    void OnEnable()
    {
        grid = new VisualElement();
        var style = grid.style;
        style.display = DisplayStyle.Grid;
        style.width = 360;
        style.height = 240;
        style.columnGap = 6;
        style.rowGap = 7;
        var part = GridTrackSize.Fraction(1);
        style.gridTemplateColumns = new List<GridTrackSize> { part, part, part };
        style.gridAutoRows = new List<GridTrackSize> { GridTrackSize.Pixels(45) };
        style.gridAutoFlow = GridAutoFlow.RowDense;

        foreach (var name in new[] { "A", "B", "C", "D", "E" })
        {
            var item = new Button { text = name };
            item.style.marginLeft = item.style.marginRight = 0;
            item.style.marginTop = item.style.marginBottom = 0;
            if (name == "A" || name == "B")
                item.style.gridColumnStart = GridLine.Span(2);
            if (name == "C")
                item.style.gridRowStart = GridLine.Span(2);
            item.clicked += () => item.text = name + " ✓";
            grid.Add(item);
        }
        GetComponent<UIDocument>().rootVisualElement.Add(grid);
    }

    void OnDisable() => grid?.RemoveFromHierarchy();
}
```

The diagram uses plain VisualElements so its bounds are independent of a button theme. The example adds interaction. If the font lacks the check mark, choose a font that includes it or replace the suffix with `" selected"`.

## Change the tracks

Set the following values after creating the items to reproduce the second layout. Positive line numbers start at 1. A negative line counts from the far edge, so `-2` selects the start of the last column.

```csharp
style.gridTemplateColumns = new List<GridTrackSize>
{
    GridTrackSize.Minmax(GridTrackSize.Pixels(160), GridTrackSize.Fraction(1)),
    GridTrackSize.Fraction(2),
    GridTrackSize.Percent(25)
};
style.gridAutoFlow = GridAutoFlow.Row;
grid[0].style.gridColumnStart = StyleKeyword.Null;
grid[1].style.gridColumnStart = 1;
grid[1].style.gridColumnEnd = 3;
grid[1].style.gridRowStart = 2;
grid[3].style.gridColumnStart = -2;
grid[3].style.gridRowStart = 1;
grid[3].style.justifySelf = Align.Center;
grid[3].style.width = 24;
```

Use [GridTrackSize](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.GridTrackSize.html) for pixels, fractions, percentages and min/max tracks. Read `layout` after a layout pass. Use a [ListView](Forms.md#reuse-rows) for long inventories so only visible rows and a small buffer need visuals. The exporter caps a panel at 4,096 elements and a grid at 4,096 tracks per axis. Measure intrinsic text sizes, nested grids and font changes with your own content.

## Bring a custom control

Define a partial class with `[UxmlElement]`, a parameterless constructor, and `[UxmlAttribute]` on each exposed property. Build permanent child controls in the constructor. Use the attribute setters to refresh them. Attach callbacks that depend on a live panel in `AttachToPanelEvent` and release them on detach.

- [Dial.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Panels/Dial.cs) includes an inherited dial, a custom button and a typed `BaseField<int>`. The [UXML](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Panels/Control.uxml) passes attributes into nested templates. Check that changing one copy leaves the others independent.
- For a setting with two limits, use [MinMaxSlider](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.MinMaxSlider.html) and handle its `Vector2` value. Test both thumbs, the selected interval, release outside the track and cancellation.
- To show progress, set `ProgressBar.title` and `value`. Name any additional labels you put inside the progress bar. Query by name so you can distinguish them from the built-in title. The [card template](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Panels/Card.uxml) uses percentage dimensions on an absolutely positioned child. Its measured width follows the parent from 300 to 210 pt.
- Use `element.schedule` for deferred changes. Pause repeating work while a panel is detached. Test removing and reattaching the panel during a transition.

Gradients and shadows use generated geometry. Check thin borders, rounded corners and overlap on the target display. A [UI Animation Clip](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UIElements.UIAnimationClip.html) can drive selected style channels such as opacity, position, color and scale. Review PS118 for skipped channels. Read [USS and motion](Forms.md#change-styles-at-runtime) for theme changes.

## Localize a label

Use the Unity 6.7 `Unity.Localization` API. Create a string table, select a project locale and include the locales you plan to offer. Use the referenced asset or Resources provider so the exporter can find the local entries. If initialization is deferred, wait for `LocalizationSettings.InitializeAsync` before reading a string.

```csharp
// Given a Label called caption and the string table Workshop.
var title = new Unity.Localization.LocalizedString();
title.SetReference("Workshop", "header");
caption.SetBinding("text", title);
```

Change [SelectedLocale](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Unity.Localization.LocalizationSettings.html) and verify that the label changes. Call `caption.ClearBinding("text")` before reusing it for unrelated content. The [test client](../Validation/Runtime/AccessorTrial.cs) exercises adjacent 64-bit keys, fallback, delayed initialization and a Smart String that displays **7 keys**, **1 key** and **8 clés**.

The Lens starts in the project locale. Offer a language selector when the device locale matters. Check PS581 for unsupported providers, custom formatters, pseudo-locales and serialized variable types.

## Localize artwork and item lists

For a map that changes with the language, put the texture and its translated title in local tables. Include the intended languages and check the size of the signed Lens with all variants present.

1. Reference the picture through `LocalizedAsset<Texture2D>`. Bind it to the Image element’s `image` property. For an icon, bind a localized Sprite to `sprite`. Keep the label’s `text` binding separate.
2. Select another locale with the panel open. Confirm each asset changes and the label still fits. Switch back, hide the panel, then reopen it. Remove any `AssetChanged` subscriptions when you stop using the asset.
3. Try a missing translation with fallback enabled and disabled. Provide a placeholder when the local provider returns no asset.

[Bookplate](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Bookplate/Runtime/BookplateTrial.cs) binds pictures, localized text and lists. [Swatchbook](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Swatchbook/Runtime/SwatchbookTrial.cs) checks synchronous and asynchronous loads, locale overrides and notifications. [Glossary](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Glossary/Runtime/GlossaryTrial.cs) changes shared keys and table entries at runtime. These comparisons use packaged data. Downloaded tables and custom remote providers need a separate delivery path.

## Read the comparison

The [signed Simulator record](../Validation/simulator/accessor.json) pairs 4,188 readings with the Unity 6.7 macOS player across 79 phases. It also checks 1,245 conditions in the client. The records include positions, field values, text, callbacks, file contents and procedural audio messages. A text string contributes several readings. The counts measure those particular tests.

To inspect a value, open the [measurement code](../Validation/Runtime/AccessorTrial.cs) and search for `RecordGrid`, `MeasureCard` or `VariableRead`. For the exact per-phase checks and inputs, see [validation](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#ui-toolkit-and-managed-code). Compare appearance, hand targeting and frame timing separately.
