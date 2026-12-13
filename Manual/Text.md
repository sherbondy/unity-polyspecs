# Scrolling and text input

Build a world-space station directory with a scrollable list, a call sign field and a Send button. The [Beacon Atlas sample](/samples/beacon-atlas/) includes a complete round you can play with a fingertip, a far ray or a keyboard.

## Light the island

1. Save your work. Choose **Tools / PolySpecs / Samples / Beacon Atlas**. In the Hierarchy, expand **Field terminal** and inspect **Chart** and **Call sign**.
2. Enter Play Mode. Press **Fern** and then **Send**. Check for one green indicator. A row tap copies its code into the field.
3. Drag a visible station upward. Releasing after a drag should leave the field empty. Find **Reef** near the bottom, or use the scrollbar at the right.
4. Type **BAY** and press Return. For **Juniper**, enter **PNE**. Choose **Replay** to clear the lights and return to the top.

![The Beacon Atlas world-space station chart in the Unity Editor](../docs/public/images/beacon-unity.png)

## Set up the scroll area

Start with a [registered world-space Canvas](UI.md#register-a-canvas). Attach a `ScrollRect` to the panel and keep an Image with **Raycast Target** on behind the list. Dragging a gap then works just like dragging a row.

| Object | Component | Settings used in the sample |
| --- | --- | --- |
| Chart | ScrollRect | Vertical on, Horizontal off, Movement Type Clamped |
| View | RectMask2D | 502 × 526, no softness |
| Directory | RectTransform | Direct child of View, width 502, height 954, top pivot |
| Row | Button and Image | Nine rows spaced 106 units apart. Child labels have Raycast Target off. |
| Chart rail | Scrollbar | Bottom To Top, permanent, linked to Vertical Scrollbar |

Keep the content at unit scale and zero local rotation. Set its top anchors together and its pivot to `(0.5, 1)`. Link **Viewport** to View and **Content** to Directory. Use a permanent scrollbar while testing. The portable runtime uses captured layout dimensions.

Try the chart from both distances. For a far drag, aim, pinch, move and release. For direct input, keep the index tip near the plane while sliding, then withdraw. Leave **Click UI On Down** off for rows inside a scrolling viewport. A click delivered at first contact cannot be undone when the drag begins.

![The scrolled chart in a live Lens Studio preview. Reef and Summit are visible and the field is still empty.](../docs/public/images/beacon-scroll.jpg)

## Connect the field

Create an **Input Field** under the Canvas. Assign the value label to **Text Component** and a separate graphic to **Placeholder**. Set line type to **Single Line**, content type to **Alphanumeric** and character limit to **3**. Disable rich text on the value label. Keep the Send button reachable when a keyboard covers the field.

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
| [Unity Play Mode](/reports/play-mode.json) | Scripted ray and fingertip input exercised scrolling, row selection, field focus and submission. |
| [Standalone keyboard](/reports/keyboard.json) | The visible Lens Studio preview accepted Fern via its keyboard simulation and Return. |
| [Full sample trace](/reports/beacon-trace.json) | A separate scripted run injected text callbacks, scrolled, completed three stations and replayed the game. |
| [Play to Lens](/reports/live-ui.json) | Unity reached 3/3 and Replay through the Lens Studio keyboard. A drag reached the bottom without selecting a row. |
| Physical SPECS keyboard | Still needs a playthrough on the glasses. |

## Limits and recovery

- **A code contains punctuation.** The editor's simulated keyboard can display an unfiltered buffer. Use the in-game label to check the value actually accepted by Unity. Keep the final check in the game.
- **A row suddenly disappears.** Nested rectangular bounds clip image triangles and their UVs. Standalone labels hide at a partial edge. Leave room for a complete line of text. Round stencils and soft edges use hard rectangular bounds.
- **No keyboard appears.** Check the field is active, editable and interactable, then check the module permission. In live mode, press from the Lens with an XR UI Input Module and a matching rebuilt player. After a scene resync, press again.
- **A build reports PS223 or PS224.** Assign the text component, remove prefilled secrets and use a supported single-line filter. Name and email checks are approximations. The standalone mapping does not run custom TMP validators or regular expressions. Full IME composition, arbitrary font assets and Unity caret rendering are outside this preview.
- **A build reports PS225.** Check the content parent, transform and scrollbar visibility. Use the chart hierarchy above as a reference.

See Snap’s [keyboard guide](https://docs.lensstudio.com/develop/capabilities/interaction/key-board), [TextInputModule](https://docs.lensstudio.com/api/lens-scripting/TextInputModule) and [permissions overview](https://docs.lensstudio.com/publish/permissions-and-privacy/permissions-overview). Review permission combinations again if you add networking or other Lens modules.
