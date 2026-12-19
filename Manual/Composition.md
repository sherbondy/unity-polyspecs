# Keyboard and text composition

Give a player a name field, let them choose a word on the keyboard and save the name when they submit. An input method editor (IME) can replace the same draft several times before it commits a word. Keep that draft out of scores, saved names and chat messages.

For a ready-made field, open [Beacon Atlas](Text.md#connect-the-field). Use the field’s `text` for the complete value and `onSubmit` for the action. Read keyboard events directly when your game draws its own typing feedback.

## Follow a word

Watch the draft change from **に** to **にほ** to **にほん**. The committed field stays empty until the player accepts **日本**. The same player can then enter Korean, a combining accent, right-to-left text and an emoji.

These are the three labels in Unity’s **IME Input** scene. In the cancellation step the scene clears the draft label and leaves its combined label untouched. Use the committed field as the source of truth. The [Unity Play Mode recording](../Validation/composition.json) and [standalone Simulator recording](../Validation/simulator/composition.json) agree at all 21 steps.

### Run the Unity example

1. In Unity 6.7 LTS, open **Window / Package Manager**. Select **Input System 6.7.0** and open **Samples**.
2. Import **Rebinding UI** first. The IME scene uses its actions asset and save component. Then import **IME Input**. Import TMP Essential Resources if Unity prompts.
3. Open **Assets / Samples / Input System / 6.7.0 / IME Input / IMEInputScene**. Enter Play Mode, enable an input method on your computer and focus the sample input. Compose a word, change the selection and commit. Try cancelling a second word.
4. Exit Play Mode. [Build a standalone Lens](Build.md) with the game panel at 16∶9. Confirm the **Input Framework (Text)** permission in Lens Studio, select the field and compare the three labels. Available input methods depend on the host. The scripted comparison feeds the same edits to both builds.

The imported Rebinding UI dependency supplies assets to this scene. Its separate playable scene still has [open API gaps](Compatibility.md).

## Listen for drafts and commits

Use [Keyboard](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.Keyboard.html) for the two event streams. Attach this component to a scene object and assign a separate uGUI label. Open a regular input field to bring up the keyboard. The example shows the current draft and counts committed UTF-16 units. Clear the count when the panel reopens.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UI;

public sealed class TypingFeedback : MonoBehaviour
{
    public Text status;
    Keyboard source;
    int units;

    void OnEnable()
    {
        units = 0;
        source = Keyboard.current;
        if (source == null) return;
        source.onIMECompositionChange += Preview;
        source.onTextInput += Accept;
    }

    void Preview(IMECompositionString value)
    {
        status.text = value.ToString();
    }

    void Accept(char value)
    {
        units++;
        status.text = units + " units received";
    }

    void OnDisable()
    {
        if (source == null) return;
        source.onIMECompositionChange -= Preview;
        source.onTextInput -= Accept;
        source = null;
    }
}
```

A supplementary character such as 🏮 arrives as two `char` values. A visible character can also include several combining marks. Use the field’s final string for validation that depends on whole characters. Let the field insert its own text. Appending every event to it again duplicates input.

For legacy code, [Input.compositionString](https://docs.unity3d.com/ScriptReference/Input-compositionString.html) exposes the draft. PolySpecs stores the requested IME cursor position. The system keyboard decides where its candidate panel appears. [Lens keyboard callbacks](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.TextInputSystem.KeyboardOptions.html) can provide a full snapshot or a replacement. A host that supplies only completed snapshots cannot show every intermediate draft.

## Choose a key

A binding such as `<Keyboard>/leftShift` identifies a control. A committed word can arrive without any matching key press. Use action bindings for shortcuts and field events for typing. Assign a [hand action](Input.md) to every shortcut the game needs on glasses.

The [keyboard recording](../Validation/simulator/keylayout.json) compares the name, path, label, key code, layout and lookup of 126 controls against Unity. These are logical controls. The check uses injected events and says nothing about an attached keyboard or a particular physical layout.

## Choose a validator

| Field | Setup | What to check |
| --- | --- | --- |
| uGUI | Select a content preset or set `onValidateInput` | Paste across a selection. Check the accepted text before applying a character limit. |
| TMP with a pattern | Set Character Validation to **Regex**. Enter `^[2-7]$` for single digits 2 through 7. | Typing `126780` yields `267`. This pattern runs per input character. |
| TMP with an asset | Assign a `TMP_InputValidator` and select **Custom Validator**. | The validator can change the string and insertion position by reference. Check one insertion per accepted key. |
| TMP with a delegate | Assign `onValidateInput`. | The delegate takes precedence over the asset. Check deletion, pasting and rejection too. |

When assigning a TMP validator in code, set both properties explicitly.

```csharp
field.inputValidator = rules;
field.characterValidation = TMP_InputField.CharacterValidation.CustomValidator;
```

The [validator example](../Validation/Runtime/BadgeValidator.cs) accepts a restricted alphabet, inserts a capital letter and advances the position. The [Simulator run](../Validation/simulator/badge.json) checks three real TMP controls through submit and end edit. Test your own rules with the character sets you plan to accept. A per-character expression alone cannot validate a whole address or player name.

## Edit through Play to Lens

Enable [XR text input](Player.md#enable-xr-text-input) in the private host and press the field from the paired Lens. Unity owns the focused control. The client receives corrections to the value and selection. Only the client that pressed the field gets the keyboard request. All paired previews can see visible labels.

- Choose **Single Line** to submit on Return. **Multi Line Submit** accepts pasted line breaks and submits on Return. **Multi Line Newline** inserts a line break. Give the viewport room for a second line.
- Use non-sensitive test values up to 1,024 UTF-16 units per field. Password and read-only fields cannot accept live edits. Changing focus or rebuilding the live scene ends the request.
- Check the final text, selection, number of changes and number of submissions. The [paired Play Mode test](../Validation/live-entry.json) covers a complete game, reversed selection, a filtered commit, Return and a field becoming read-only.

## Check on glasses

Try a short name, a long replacement and a cancelled draft. Submit with a ray, then repeat with direct touch. Confirm the caret lands after the accepted text, the keyboard dismisses and only one submission arrives. Check the actual set of languages available and the [glyphs in your font](Text.md#verify-a-dynamic-font) separately. Physical composition and candidate placement still need device verification.
