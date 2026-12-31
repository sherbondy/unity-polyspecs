# Try Unity’s XR Interaction Toolkit Examples

Start with the pegboard. Pick up a red peg, release it over an empty socket and check that a replacement is waiting in the rack. That short exercise takes you from a near grab through a socket handoff and a new instance of a prefab.

These six scenes come from [Unity’s XR Interaction Toolkit Examples](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples/tree/881f7e197c7b0958621ebd1a05f249bbe254d36f). Get the project separately. For a scene you can open directly from the PolySpecs download, use [Hand Lab](Hands.md) or [Updraft](Controls.md).

## Set up the project

1. Work in a copy of the [pinned project](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples/tree/881f7e197c7b0958621ebd1a05f249bbe254d36f). The samples were authored for XRI 3.4. The tested import uses Unity 6.7 LTS, URP 17.7, Input System 6.7, XRI 3.7, XR Hands 1.10 and OpenXR 1.16.1. Keep the original sample scripts and prefabs.
2. Resolve the [Unity 6.7 migration](Install.md#bring-an-existing-game-to-unity-67). In the project's `Keychain.cs`, update the key set and its lookups together. The tested copy uses `HashSet<EntityId>` with `GetEntityId()`. The other 108 C# source files in the [comparison](../Validation/stations.lock.json) stayed unchanged.
3. [Install the bridge and XR packages](Install.md#add-the-packages). Open **Assets / XRI_Examples / Scenes / Station_04_SocketInteractors_Isolated**. Keep the supplied XR Origin and interactors. Check the [Teleport interaction layer](Rig.md#configure-the-starter-assets-teleport-layer) before changing any masks.
4. In a copy of the scene, place the XR Origin and choose **Add Component / PolySpecs / Volume** to add a volume to it using the settings below. Check that there is just one active volume and one main camera. Save and choose **Tools / PolySpecs / Build and Preview**. Select **Standalone game**, keep audio enabled and use a texture limit of 1024.
5. Run **Analyze**. Review the asset, lighting and controller diagnostics. Build the SPK and open the generated Lens Studio project. Use [Preview Lens](Device.md) for hand tracking. Face the play area when the Lens starts. The game runs on the glasses after loading.

## Put the controls within reach

The original rooms contain tables and machines several Unity units apart. Move the XR Origin to face one activity. Use **Align Camera** with zero offset. Set **Centimeters Per Unit** on the volume to bring the activity closer. This keeps the game’s colliders, grab distances and velocities in their original Unity units. Retune the starting pose for your reach before trying a second activity.

| Station | XR Origin X | Y adjustment | Z | Y rotation | cm per unit |
| --- | ---: | ---: | ---: | ---: | ---: |
| 01 · Controls | 2.59 | 0 | −1.608 | −90° | 48 |
| 02 · Grabs | 2.48 | 0 | −1.74 | −90° | 45 |
| 03 · Two hands | −2.715 | +0.18 | 0.215 | −60° | 51 |
| 04 · Pegboard | −0.9 | −0.136 | 0.3 | −90° | 49 |
| 08 · Claw | −0.58 | 0 | 0.49 | −90° | 54 |
| 09 · Door | −1.218 | 0 | −0.274 | −90° | 63 |

Use world coordinates. Add the Y adjustment to the original XR Origin height. Leave pitch and roll at zero. The [test exporter](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Editor/StationsBuild.cs) applies these changes in memory and restores the starting pose. It checks that the saved scene bytes stayed intact.

## Follow the hands

Choose a station and step through the recorded input. The positions show where the replay sent the hands relative to the camera at launch. The checkpoints show what the example actually did. They are separate signals. A correct input can still leave an object in the wrong place.

| Scene | Try this | Expected response |
| --- | --- | --- |
| [04 · Pegboard](../Validation/simulator/station04.json) | Pinch a red peg near the rack, move to an empty cell and release. Repeat with violet. | The dispenser refills. Each peg snaps to its own [socket](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-socket-interactor.html). |
| [01 · Controls](../Validation/simulator/station01.json) | Pinch the lever and sweep it back and forth. Drag the small slider. Press the button with an open fingertip. | The controls reach both ends. The button returns as the fingertip withdraws. This is a 3D control. For Canvas buttons, use [poke with uGUI](Hands.md#poke-a-canvas). |
| [02 · Grabs](../Validation/simulator/station02.json) | Pick up and drop an item from each group on the table. | Compare instantaneous, kinematic and velocity tracking on the [grab interactables](https://docs.unity3d.com/Packages/com.unity.xr.interaction.toolkit@3.7/manual/xr-grab-interactable.html). The replay also moves virtually to a separate table with a ribbon stick. Stay at the first table on glasses. |
| [03 · Two hands](../Validation/simulator/station03.json) | Grab the rear handle of the two-handed launcher. Lift, add the front grip, move that hand sideways and release it. | Both grips affect aim. The first hand keeps the launcher when the second lets go. |
| [08 · Claw](../Validation/simulator/station08.json) | Hold the button down with the right fingertip until a prize rises. Use the left hand to move the stick toward the chute. Release the button and reach into the tray. | The claw carries the prize to the chute. The prize falls into the tray and can be picked up. |
| [09 · Door](../Validation/simulator/station09.json) | Insert the loose key, let go, grasp the seated key and turn it. Rotate the handle and pull. | The key seats before it can turn. The door stays closed until unlocked and unlatched. |

## Diagnose an interaction

- **The wrong object highlights.** Inspect [target filters](Rig.md#choose-between-overlapping-targets), interaction masks and the collider used for distance. With a near and a far target, check which one wins before closing your fingers.
- **The peg rack reports [PS404](https://polyspecs.dev/diagnostics/#PS404).** Each of the nine dispensers uses `XRInfiniteInteractable` to spawn a peg and request selection. Leave those sockets as supplied. If a board cell refuses a dropped peg, check its trigger and [starting selection](Rig.md#start-with-an-object-in-a-socket).
- **The mallet reports [PS218](https://polyspecs.dev/diagnostics/#PS218).** In Station 02 the Mallet prefab has empty `SetActive` targets on **Activated** and **Deactivated**. Grabbing and releasing test **Select**, a separate action. Assign a target in Unity before testing **Activate**.
- **The second hand steals the object.** Inspect **Select Mode** and the list of multiple grab transformers. Test the first grip alone, add the second and release them in both orders.
- **A button responds in Unity but only highlights on glasses.** Check whether the action expects a controller’s **Activate** input or a physical displacement. A grab, a trigger press and a poke are different actions. Check [bindings and actions](Input.md).

## What the checks cover

The [replay](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Interop/StationTrace.js) feeds generated hand poses through the spatial input path with a 30 Hz game clock. The [verifier](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/station-measures.mjs) checks the order, values and outcomes and reads elapsed Simulator frame times separately. The exporter check follows 58 callback slots to their implementations across the six scenes, including inherited socket methods. The Simulator checks 65 interaction outcomes separately. Station 03 also verifies which hand supplies the launcher’s activation input after each grip and checks that the animation controller releases the input. A registered callback may belong to a control the replay never touches. Simulator averages ranged from 23.17 to 28.24 fps. Each run fell below the 30 fps target. Reserve a separate pass for the combined room, controller actions, material appearance, real hand tracking and device timing.

Eye gaze needs a pose source. Hand tracking alone has no vibration output. The grab scene contains missing event receivers in Unity. Some Fresnel shading, particles, bloom and lighting use approximations. Check the build report before relying on those effects.

The [selection tests](../Validation/simulator/xr-selection.json) compare 1,427 values against a Unity macOS player. They cover manager registration, sockets, filters and changes to selection and hover lists as hands join or leave. See [Track the hands on an object](Rig.md#track-the-hands-on-an-object) for a two-hand example. The original examples and assets stay in your project.
