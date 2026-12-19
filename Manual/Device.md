# Test on glasses

A standalone preview and a live development player exercise different paths. Start with a standalone game so you can test tracking and placement independently of network latency.

For [Tide Bell](Tabletop.md#place-the-harbor), compare the board to a physical reference, then close and reopen the Lens. Record whether tracking resumes at the same position and orientation. Keep anchor identifiers and images of your surroundings out of public reports.

## Pair with Lens Studio

1. Open the exported `Project/PolySpecs.esproj`. Check the SPECS 27 preview and resolve script or asset errors in the Logger.
2. Follow Snap’s [device connection guide](https://docs.lensstudio.com/get-started/connect-and-test/connect-lens-studio-to-specs) to pair the glasses with Lens Studio.
3. Use [Send to SPECS](https://docs.lensstudio.com/get-started/connect-and-test/send-a-lens-to-specs) for this project, then open **Preview Lens** on the glasses. A new send can replace the current preview.

![The Orbit Foundry board as it appears in Lens Studio Preview](../docs/public/images/orbit-start.jpg)

## Check alignment

Face an open area where you can comfortably reach the board. Raise one hand. Check the index and thumb markers, then turn your head while keeping that hand still. Repeat at a second depth. The markers should follow the fingertips. The far ray should point at the highlighted target.

If the markers move with your head, check the volume scale and remove any extra camera transform in your extension. The tracker already supplies world-space positions. See [hand coordinates](Hands.md#where-the-ray-starts).

## Complete a round

| Action | What to observe |
| --- | --- |
| Aim at Show paths | A hover frame appears before selection. |
| Approach with the index finger | The beam gives way to the near indicator. |
| Touch, hold and leave | The button changes once and the frame returns to idle. |
| Grab a planet | The marker contracts and the planet moves with the grab. |
| Lose tracking during a grab | The object releases and the art disappears. |
| Fill all three rings | The count reaches 3 / 3. Reset restores the round. |

![The hover frame on the Show paths control in Lens Studio](../docs/public/images/orbit-focus.jpg)

## Check the keyboard in both UI systems

Select **Tools / PolySpecs / Device checks / Phrasebook (uGUI)**, build the scene and send it to SPECS. Choose **Phrasebook (UI Toolkit)** for the second build. They use the same [C# script](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/Phrasebook.cs). One uses a world-space Canvas and an InputField. The other uses a UIDocument and a TextField.

1. Select the field. Enter **café** and confirm the keyboard edit. Choose **Check**.
2. Move to the end. Add **s** and check **cafés**.
3. Select the whole word, replace it with **niño** and check again. Choose **Reset** to repeat.

Use a keyboard with a candidate bar if available. **Composing** means the game received an active draft. You can change it without submitting the word. **Edits observed / No draft event** means the field accepted text without reporting a draft. An accented character can arrive in a single commit. That edit alone cannot confirm [IME composition](Composition.md#follow-a-word).

Record the result for each panel and whether moving the cursor, replacing text and resetting worked. The sample logs counts, so you can report a result without sharing typed text. A Simulator replay can drive the input callbacks. Test the SPECS keyboard itself on the glasses.

## Check a persistent anchor

Build [Tide Bell](Tabletop.md#place-the-harbor) with AR Foundation. Scan a table, place the board inside the detected surface and ring a bell. When **Saved** appears, close the Lens and reopen the same preview. Look at the table from another angle. Compare the center and orientation of the board with a fixed mark. Keep the anchor ID private.

## Measure sustained play

Use the [ten-minute frame test](Performance.md#time-ten-minutes-on-glasses) in **Orbit Foundry** and **Tidepool**. Play multiple rounds in each. Check both the average and P95. A preview that only displays the board cannot measure gameplay.

## Compare live behavior

Use [Play to Lens](Player.md) to build a separate development player. Start Play Mode and check the **SPECS** row in Unity. Change the scene title and confirm that you see it on the glasses. Repeat the same gestures. Compare ray response and movement of held objects separately.

## Record useful evidence

Save the package hash, Unity and Lens Studio versions, device software version, build mode, sample and reproducible actions. Describe the delay or offset relative to a stationary object. Remove keys, URLs and tracking data from shared reports. Capture other people or private surroundings only with permission.

To measure sustained frame times, [capture ten minutes of play](Performance.md#time-ten-minutes-on-glasses) in each game. Save the complete interval log privately and share the frame summary with the build details.

[Device observations](../Validation/device.md) describe what was actually tested. A simulator preview cannot establish sensor accuracy or device frame rate.
