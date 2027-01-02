# Scrolling and text input

Build a world-space station directory with a scrollable list, a call sign field and a Send button. The [Beacon Atlas sample](https://polyspecs.dev/samples/beacon-atlas/) includes a complete round you can play with a fingertip, a far ray or a keyboard.

## Light the island

1. Save your work. Choose **Tools / PolySpecs / Samples / Beacon Atlas**. In the Hierarchy, expand **Field terminal** and inspect **Chart** and **Call sign**.
2. Enter Play Mode. Press **Fern** and then **Send**. Check for one green indicator. A row tap copies its code into the field.
3. Drag a visible station upward. Releasing after a drag should leave the field empty. Find **Reef** near the bottom, or use the scrollbar at the right.
4. Type **BAY** and press Return. For **Juniper**, enter **PNE**. Choose **Replay** to clear the lights and return to the top.

![The Beacon Atlas world-space station chart in the Unity Editor](../docs/public/images/beacon-unity.png)

When you export this scene, PS334 flags the host keyboard. Text and selection callbacks work, but SPECS controls keyboard placement, appearance and suggestions. Keep the field visible without relying on a keyboard rectangle. Players can also select a station to enter its code.

## Set up the scroll area

Start with a [registered world-space Canvas](UI.md#register-a-canvas). Attach a `ScrollRect` to the panel and keep an Image with **Raycast Target** on behind the list. Dragging a gap then works just like dragging a row.

| Object | Component | Settings used in the sample |
| --- | --- | --- |
| Chart | ScrollRect | Vertical on, Horizontal off, Movement Type Clamped |
| View | RectMask2D | 502 × 526, no softness |
| Directory | RectTransform | Direct child of View, width 502, height 954, top pivot |
| Row | Button and Image | Nine rows spaced 106 units apart. Child labels have Raycast Target off. |
| Chart rail | Scrollbar | Bottom To Top, permanent, linked to Vertical Scrollbar |

Keep the content at unit scale and zero local rotation. Set its top anchors together and its pivot to `(0.5, 1)`. Link **Viewport** to View and **Content** to Directory. Start with permanent visibility. For **Auto Hide And Expand Viewport**, place the viewport and both scrollbars directly under the ScrollRect. Link each bar and set its spacing. Resize content so the vertical bar forces the horizontal one to appear. Shrink it again. Verify both bars disappear and the viewport regains its space.

The [scroll replay](../Validation/simulator/scroll.json) compares 48 layouts against Unity Play Mode, including two-axis overflow, inactive axes, permanent and automatic bars, spacing, stepped values and reverse handle directions. All 2,352 fields met the simulator tolerance of 0.002. The [offline test](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/scroll.test.mjs) repeats the comparison at 15, 30, 60, 90 and 120 Hz.

Try the chart from both distances. For a far drag, aim, pinch, move and release. For direct input, keep the index tip near the plane while sliding, then withdraw. Leave **Click UI On Down** off for rows inside a scrolling viewport. A click delivered at first contact cannot be undone when the drag begins.

![The scrolled chart in a live Lens Studio preview. Reef and Summit are visible and the field is still empty.](../docs/public/images/beacon-scroll.jpg)

## Clip text and images

For a rectangle, add **RectMask2D** to the viewport. Padding is measured from the left, bottom, right and top. You can update it when the panel changes size. Softness uses a hard edge.

For a round window, put a circular **Image** and [Mask](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/manual/script-Mask.html) on the same object. Parent the artwork and label to the window. Clear **Show Mask Graphic** to hide the writer while retaining its silhouette. Image and RawImage writers use the native stencil. Siblings can reuse bits after a masked subtree has drawn. A nested mask needs its own bit. The eight-bit buffer also serves SpriteMask bands.

The Lens Studio Text2D material preset clips partial glyphs. A missing preset can hide the whole line at a boundary. A missing stencil buffer, unsupported writer or exhausted bit budget can fall back to rectangular clipping. PS222 describes the affected path. A masked visual can still accept hits at transparent corners. Set an alpha threshold on the Image if the hit region must follow the sprite. [Compare the actual mask and text captures](UI.md#compare-unity-ui-renders).

## Size a runtime label

For a legacy [uGUI Text](https://polyspecs.dev/bindings/unityengine-ui/#type-ui-text) component, set `font`, `fontSize`, `fontStyle` and `text` before reading `preferredWidth`. Set the available width before asking for `preferredHeight`. The latter depends on word wrapping. A narrow line can increase the height even if every character fits by itself.

![The Wayfinding text check in Lens Studio with a left-aligned white heading, italic mint caption, outlined counter and blue shadow under the route line](../docs/public/images/wayfinding-panel.jpg)

The panel uses a serialized Font reference and Unity’s built-in `LegacyRuntime.ttf`. The Lens carries measurements for supported sizes and styles. The glyphs come from the Lens text renderer. Expect differences in kerning, line breaks, fallback glyphs, outlines and baseline placement on the glasses.

| When the label needs… | What to do |
| --- | --- |
| Room for a changing score | Read `preferredWidth` after the change, or use a Layout Group and Content Size Fitter. Avoid a LayoutElement that overrides the same axis. |
| A fixed rectangle | Set `resizeTextForBestFit` and both size limits. The bridge searches for a size that fits, within 1 to 512 px. Best fit and mixed rich-text sizes are estimates. |
| A glow or keyline | Change `Shadow.effectColor`, `effectDistance` and `useGraphicAlpha`. Lens Text maps one outline and one drop shadow. Check thin strokes against a bright background. |
| A graphic shadow | A supported Image or custom mesh gets offset geometry before clipping. An outline adds four copies. Watch the vertex budget on tiled images. |

For dynamic measurements the exporter includes integer sizes through 64 px, selected larger sizes and the authored sizes. It records printable ASCII advances, selected character pairs and up to 256 additional characters found in authored labels. Other sizes can use a scaled row. New characters may use fallback widths. This does not model full script shaping or transfer font files. The legacy metrics are separate from TextMesh Pro.

The [Simulator check](../Validation/simulator/typepanel.json) repeats 1,296 width and height comparisons across four styles and three spacing choices. The offline test also checks 19 strings at eight sizes and each integer width from 1 to 320 against Unity’s measured wrap transitions. The [source of the test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Editor/TypePanelTrials.cs) shows exactly which strings were measured.

## Update a TextMeshPro score

Use a **TextMeshPro - Text (UI)** component on a world-space Canvas. Set the Event Camera, choose a font asset and start with a rectangle at least as wide as the longest score. Import **TMP Essential Resources** if Unity prompts for them. Assign the text component to the script in the Inspector.

```csharp
using TMPro;
using UnityEngine;

public sealed class RoundScore : MonoBehaviour
{
    [SerializeField] TextMeshProUGUI label;
    int lastScore = -1;

    public void SetScore(int points)
    {
        if (points == lastScore) return;
        lastScore = points;
        label.text = $"Score {points} / 210";
    }
}
```

Call `SetScore(0)` at the start of the round. Call it again after an award. Unity queues the label for a redraw. Use [ForceMeshUpdate](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/api/TMPro.TMP_Text.html#TMPro_TMP_Text_ForceMeshUpdate_System_Boolean_System_Boolean_) only when another script needs the new geometry in the same frame.

### Check font coverage

1. Collect the characters your game can display, including translated strings, player names and emoji. Enter them in a test label with the same font and material as the game.
2. In the font asset’s Inspector, check the character table. Add a project font with the missing characters to **Fallback Font Assets**. For a dynamic fallback, include its source face in the player. Use fonts you have permission to distribute.
3. Export the label, look for missing character warnings and inspect the fallback submesh in the Simulator. Recheck the [size report](Build.md) after adding fonts.

The desktop can use installed system fonts. A standalone Lens needs the font bytes in the package. In **Build and Preview → Scenes and code**, choose a **Noto Emoji** mode for games using TextCore system fallback.

| Mode | When to choose it |
| --- | --- |
| **When Missing** | The default. With native modules and system fallback enabled, include the face only when it fills a detected gap in saved text. |
| **Always** | Chat, player names and other runtime text. The exported program still needs a TextCore fallback lookup. |
| **Disabled** | You supply every fallback face. |

Budget about 2 MB before compression for the monochrome face. Its glyph shapes, spacing and line breaks can differ from the host OS. The [emoji test](../Validation/Runtime/Clients/EmotesTrial.cs) checks whether the label generates visible glyphs. It does not establish color emoji support or exact desktop typography.

For predictable line spacing, assign the same redistributable fallback in **TextMesh Pro Settings** in Unity and include the font data in the Lens. The macOS player can choose Apple Color Emoji for U+1F60A, while a standalone Lens can choose Noto Emoji. The fallback’s ascent can move every character on its line. Check the baseline and the last word as well as the emoji.

### Supply a fallback font

1. Import a TrueType or OpenType font that covers the missing characters. Enable **Include Font Data** in the font’s Inspector. For a monochrome emoji test you can use [Noto Emoji and its license](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoemoji).
2. In **Build and Preview**, choose **Standalone game** and expand **Scenes and code**. Drag the font to **Text fallback fonts → Add font**. Use **Up** to give a font priority. The label’s primary font and explicit fallbacks still take precedence.
3. Run **Analyze**. [PS483](https://polyspecs.dev/diagnostics/#PS483) lists missing characters by Unicode number. Check the text in the Simulator, including a name typed during play. Budget for the font file and the generated atlas. Remove any unused faces.

The list applies to TextCore requests for a system fallback. The first listed font containing the requested glyph wins. Other embedded faces are tried afterward. Text settings that disable system fallback still apply. Use a unique filename for each font. A font collection uses its first face.

```csharp
var options = new PolySpecs.Editor.BuildOptions {
    emojiFallback = PolySpecs.Editor.EmojiFallbackMode.WhenMissing,
    fallbackFontPaths = new[] { "Assets/Fonts/Symbols.ttf", "Assets/Fonts/Body.otf" }
};
```

For a command-line build, set `-polyEmojiFallback WhenMissing`, `Always` or `Disabled`. For project fonts, pass `-polyFallbackFonts "Assets/Fonts/Symbols.ttf;Assets/Fonts/Body.otf"`. Separate project paths under `Assets/` or `Packages/` with a semicolon. The exporter never searches the Mac’s system fonts.

**Analyze** checks the first 16,384 distinct non-ASCII characters in saved labels against character tables, sprite tables and the first face of each embedded font. It can’t predict text supplied at runtime or which glyphs a shaping engine will select. Preview the actual strings in your game. The [signed fallback replay](../Validation/simulator/lettercase.json) compares 240 measurements for four symbols against Unity using the same fonts.

### Compare the two text modes

In Unity 6.7, use `label.enableAdvancedText` to select the Advanced Text Generator. Keep the source face in the project for shaping. Enable native modules for the standalone Lens. Check your fallback fonts with the actual names, accents and scripts in your game. The Lens can only choose among embedded faces. A static atlas without its source uses the saved glyph metrics and pair adjustments.

The bridge compiles managed TextMeshPro code from the installed package. The standalone TextCore runtime uses FreeType to read and rasterize faces, HarfBuzz for shaping and SheenBidi for bidirectional runs. This work happens on the Lens. Font data and native code count toward the [build budget](Build.md).

The [Score Card trial](../Validation/simulator/scorecard.json) compares counts, vertex positions and preferred sizes for four strings in each mode. It then changes a score 30 times. Try a long score and turn your wrist while scoring. Check [the time between frames](Performance.md#inspect-a-flight) during the redraws.

The [host comparison](../Validation/text-layout.json) covers 152 layouts with one source face and 20 editing strings. Two layouts differed by more than 1/32 point. The largest difference was 0.046875 points. With an ellipsis, a hidden character can lack a line. PolySpecs places its cursor on the last visible row. The comparison checks the visible geometry and tests the fallback separately. Test your own fonts, rich text, fallback chains and keyboard composition on SPECS.

## Verify a dynamic font

For a label that builds its own glyph mesh, include the font source in Unity and enable native modules in the standalone build. Check the font license before distributing that source. Try a short line with close pairs such as **AV**, a combining accent and a word that nearly reaches the line break. Inspect the wrap, spacing and material on the Lens alongside the Unity player.

PolySpecs reads both [glyph adjustments](https://docs.unity3d.com/ScriptReference/TextCore.LowLevel.GlyphPairAdjustmentRecord.html) from the face. A font asset can override ligature or character spacing behavior. The exporter keeps defined overrides saved in the asset. Raw face records use the default spacing rules. If **PS327** identifies invalid override flags, inspect the pair in Unity. The Lens uses the default for that record and keeps the two glyph offsets.

See the [package comparisons](Packages.md#compare-the-scenes) for measured text meshes, including missing or different vertices.

### Inspect the font pages

A dynamic font packs new glyphs onto texture pages. Each text label assigns its own material slots to the pages it uses. Choose **Slot 1** and change from **20 letters** to **35 characters** in the [interactive example](https://polyspecs.dev/text-input/#inspect-the-font-pages). The same slot changes from page 1 to page 3 when the label starts with different letters. Pick a character or use the arrow keys to see its four vertices and the corners of its texture rectangle.

When editing a character’s vertices, get the mesh for that character. A single label can span several meshes.

```csharp
label.ForceMeshUpdate();
var layout = label.textInfo;
for (int i = 0; i < layout.characterCount; i++)
{
    var ch = layout.characterInfo[i];
    if (!ch.isVisible) continue;
    var mesh = layout.meshInfo[ch.materialReferenceIndex];
    for (int offset = 0; offset < 4; offset++)
        mesh.vertices[ch.vertexIndex + offset].y += 0.1f;
}
label.UpdateVertexData(TMP_VertexDataUpdateFlags.Vertices);
```

The [Atlas client](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Packages/Runtime/AtlasTrial.cs) creates a dynamic font with 128 × 128 textures, draws a world label and a canvas label, then changes both. The [recording](../Validation/unity67-library/simulator/pkg-atlas.json) checks 110 character quads, including texture assignment, positions, UVs, colors and indices. Try your own longest translation. Verify the label after a cold launch and again after visiting other screens that use the same font.

## Connect the field

Create an **Input Field** under the Canvas. Assign the value label to **Text Component** and a separate graphic to **Placeholder**. Set line type to **Single Line**, content type to **Alphanumeric** and character limit to **3**. Disable rich text on the value label. Keep the Send button reachable when a keyboard covers the field.

With uGUI 2.7, the character limit counts accepted characters when you assign text. For example, an alphanumeric field with a limit of three accepts `LEF` from `L*EF`. Validate on submission too, especially when the field has its own callback.

This example avoids duplicate listeners after the panel is reopened. Use `SetTextWithoutNotify` when clearing a value from inside a callback. Update the button explicitly after a silent change.

```csharp
using UnityEngine;
using UnityEngine.UI;

public sealed class StationEntry : MonoBehaviour
{
    public InputField field;
    public Button send;
    public Text status;

    void OnEnable()
    {
        field.onValueChanged.AddListener(CheckLength);
        field.onSubmit.AddListener(Submit);
        send.onClick.AddListener(Click);
        CheckLength(field.text);
    }

    void OnDisable()
    {
        field.onValueChanged.RemoveListener(CheckLength);
        field.onSubmit.RemoveListener(Submit);
        send.onClick.RemoveListener(Click);
    }

    void CheckLength(string code) => send.interactable = code.Length == 3;
    void Click() => Submit(field.text);

    void Submit(string code)
    {
        if (code.Length != 3) return;
        status.text = code.ToUpper() == "BAY" ? "Reef online" : "Try again";
        field.SetTextWithoutNotify("");
        send.interactable = false;
    }
}
```

The standalone bridge also accepts a `TMP_InputField` with an assigned text component. Use `onValueChanged` for validation, `onSubmit` for Return and `onEndEdit` for cleanup. Ending an edit can mean focus moved elsewhere. Avoid sending a second copy of the code from `onEndEdit`.

### Choose who edits a TextMesh Pro field

**System keyboard.** Leave `shouldHideSoftKeyboard` off. Focus the field and read the value accepted by `onValueChanged`. While the mobile keyboard owns editing, TextMesh Pro can ignore characters sent directly to [ProcessEvent](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/api/TMPro.TMP_InputField.html#TMPro_TMP_InputField_ProcessEvent_UnityEngine_Event_). Typing in a desktop player can take a different path.

**Your own XR keypad.** Turn on [shouldHideSoftKeyboard](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/api/TMPro.TMP_InputField.html#TMPro_TMP_InputField_shouldHideSoftKeyboard) before focusing the field. Send one event per button press. The field still applies its character limit and content type.

```csharp
using TMPro;
using UnityEngine;

public sealed class CodePad : MonoBehaviour
{
    public TMP_InputField field;

    void Awake() => field.shouldHideSoftKeyboard = true;

    public void PressSeven()
    {
        field.ProcessEvent(new Event { type = EventType.KeyDown, character = '7' });
        field.ForceLabelUpdate();
    }
}
```

[Keynote](../Validation/simulator/keynote.json) checks the default keyboard choice on each host, then types through the same in-place path on both. Its integer field accepts `178` from `1a78.0` with a three-character limit. This comparison uses scripted events. Verify the system keyboard separately on your glasses.

## Build controls at runtime

Use the same factories as in Unity. For uGUI, create a field with `DefaultControls.CreateInputField(resources)`. For a TMP dropdown, use `TMP_DefaultControls.CreateDropdown(resources)`. Parent the returned object under a Canvas with `SetParent(canvas.transform, false)`. Keep an active EventSystem in the scene and give every field a font and text component. Assign the resources needed for frames, handles and checks.

- **Initialize without an event.** Call `SetTextWithoutNotify` before selecting a saved entry. Listen for user changes with `onValueChanged`.
- **Validate the whole edit.** Test a preset, then a custom validator. Try deleting the selection, cancelling, entering a value over the character limit and pasting over selected text. Check the stored value as well as the displayed label.
- **Check selection and focus.** Open a list, select an item, dismiss it and open it again. Make sure focus moves with the visible selection and a hidden popup no longer intercepts input.

The [uGUI edit test](../Validation/simulator/forms.json) records ten content presets, selection, validation, navigation and cancellation. The [TMP factory test](../Validation/unity67-library/simulator/pkg-panels.json) creates the controls in code. The [focus test](../Validation/unity67-library/simulator/pkg-focus.json) runs the installed TMP controls. Synthetic events leave device text composition, grapheme boundaries and keyboard presentation to check separately.

For [text composition and multiline fields](Composition.md), compare the draft to the committed value. Try reversed selection and submit a second word before you add a score or save the name.

## Check the SPECS keyboard

1. Exit Play Mode. Analyze and build a standalone SPK. Open **Project/PolySpecs.esproj** from the build output.
2. Check **Project Settings / Platform Settings / Lens Permissions** for **Input Framework (Text)**. The exporter includes `TextInputModule` for mapped text fields.
3. Run the SPECS simulator. Select the field in the preview, then type **lef** when Lens Studio shows **Keyboard Simulation**. Confirm that Send enables. Press Return and look for **1 / 3**.
4. For a [Play to Lens session](Player.md#enable-xr-text-input), enable **XR text input** and rebuild the private host. Use only non-sensitive demo data. Paired previews mirror visible text.
5. For [physical testing](Device.md), target the field with one fingertip. Confirm that the keyboard opens, enter a code, dismiss and reopen it, then repeat with a ray. Try selecting a row while editing.

![Lens Studio’s SPECS keyboard simulation with a call sign typed in the field](../docs/public/images/beacon-typed.jpg)

## What has been checked

| Check | Result |
| --- | --- |
| [Unity Play Mode](../Validation/play-mode.json) | Scripted ray and fingertip input exercised scrolling, row selection, field focus and submission. |
| [Standalone keyboard](../Validation/simulator/keyboard.json) | The visible Lens Studio preview accepted Fern via its keyboard simulation and Return. |
| [Full sample trace](../Validation/simulator/beacon-trace.json) | A separate scripted run injected text callbacks, scrolled, completed three stations and replayed the game. |
| [Play to Lens](../Validation/live-ui.json) | Unity reached 3/3 and Replay through the Lens Studio keyboard. A drag reached the bottom without selecting a row. |
| [Paired edits](../Validation/live-entry.json) | Unity 6.7 and a local client completed a round, replaced a selection and checked a custom TMP validator. |
| [IME Input](../Validation/simulator/composition.json) | Unity’s example and the Simulator produced the same three labels at 21 steps with synthetic callbacks. |
| Physical SPECS keyboard | Still needs a playthrough on the glasses. |

## Limits and recovery

- **A code contains punctuation.** The editor's simulated keyboard can display an unfiltered buffer. Use the in-game label to check the value actually accepted by Unity. Keep the final check in the game.
- **A row suddenly disappears.** Check the viewport padding, any overlapping masks and PS222. Verify that the Text2D preset is available for partial labels and that the row’s Maskable checkbox is set.
- **No keyboard appears.** Check the field is active, editable and interactable, then check the module permission. In live mode, press from the Lens with an XR UI Input Module and a matching rebuilt player. After a scene resync, press again.
- **A build reports PS223.** Assign the text component and clear the initial value on a masked field. For rejection and correction during typing, [check the validator](Composition.md#choose-a-validator).
- **A build reports PS225.** Check the content parent, transform, viewport and placement of expanding scrollbars. Use the chart hierarchy above as a reference.

See Snap’s [keyboard guide](https://docs.lensstudio.com/develop/capabilities/interaction/key-board), [TextInputModule](https://docs.lensstudio.com/api/lens-scripting/TextInputModule) and [permissions overview](https://docs.lensstudio.com/publish/permissions-and-privacy/permissions-overview). Review permission combinations again if you add networking or other Lens modules.
