# Connect a settings menu

Use the same Input Actions asset for a Unity game and its uGUI menu. Keep the menu responsive while a player changes a key, and make sure choosing a new control never fires a shot.

## Follow a control into play

Try **Change Fire**, then **Reset** and **Reload**. At **Fire a shot**, check the control the game reads. Step forward to see what happens to the original movement keys.

Each step compares an observation in Unity 6.7 Play Mode with the same step in a signed Lens. The replay uses Unity’s **Rebinding UI** game. It shows the recorded state of the controls. The [interactive picker](Rebinding.md#try-the-picker) lets you choose controls yourself.

## Connect the actions

1. Open your Input Actions asset. Put movement and firing on a **Gameplay** map. Put **Move**, **Submit**, **Cancel**, **Point**, **Click** and **ScrollWheel** on a **UI** map. Use [Unity’s UI action types](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/using-ui-input-module.html) so a pointer position produces a Vector2 and a click produces a button value.
2. On the EventSystem, add [Input System UI Input Module](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.UI.InputSystemUIInputModule.html). Assign the asset and check each action slot. Use one active module for this menu. Keep a Graphic Raycaster on the Canvas and set a **First Selected** button so the directional pad has a starting point.
3. For a scene with **Player Input**, assign the module in **UI Input Module** on that component. Look up actions on `playerInput.actions`. Its private asset can differ from the project asset.
4. Open the menu. Disable the gameplay map, enable the UI map and select the first control. Tap a direction to move once, then hold to check **Move Repeat Delay** and **Move Repeat Rate**. Link each **Button** to its intended **Selectable** through Navigation if the default order is ambiguous.
5. Start [interactive rebinding](Rebinding.md#wire-up-the-menu) on the disabled gameplay action. Keep the UI map and a way to cancel available. Release the selecting control, accept the replacement, dispose the operation and restore the active map on close.

A settings button and a weapon can share a physical control. Use `WithMatchingEventsBeingSuppressed()` to catch matching input. With that option active, add `WithActionEventNotificationsBeingSuppressed()` to let device state change while action notifications stay quiet. See [RebindingOperation](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputActionRebindingExtensions.RebindingOperation.html). When refreshing several labels together, check the final paths and displays after the operation.

## Adjust sensitivity

Add a **Scale** processor to an axis binding in the **Desktop** binding group. Set a slider range of 0 to 2 with a starting value of 1. In this example the new factor only applies to matching bindings.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Processors;

public sealed class AxisSensitivity : MonoBehaviour
{
    public InputActionReference axis;

    public void SetFactor(float value)
    {
        var group = InputBinding.MaskByGroup("Desktop");
        axis.action.ApplyParameterOverride<ScaleProcessor, float>(
            p => p.factor, value, group);
    }
}
```

Assign the reference, then connect **Slider → On Value Changed** to **SetFactor** using its dynamic float argument. Set it to 1.2 and read the processed value at half travel. With no other processing, 0.5 becomes 0.6. For a paired player, resolve the matching action on the player’s copy first.

- Use [GetParameterValue](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputActionRebindingExtensions.html) to read the selected field. A nullable result with no value means no matching parameter was found.
- A [parameter override](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/set-binding-parameters-code.html) can target an asset, a map or an action. Use a mask to narrow it, or supply a binding index on the action. Name the processor, composite or interaction when a field name is ambiguous, for example `"scale:factor"`.
- The typed selector reads a field. Arbitrary expression compilation is outside this path. Keep slider settings in your save data and reapply them when loading. The [binding JSON](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/save-load-rebinds.html) stores binding overrides separately.

## Try the Unity sample

1. In a Unity 6.7 URP project with [PolySpecs installed](Install.md), open **Window → Package Manager**. Select **Input System 6.7.0 → Samples → Rebinding UI → Import**. Import TMP Essential Resources if prompted. Open **RebindingUISampleScene** inside the imported sample.
2. In Play Mode press **W**, then **Escape**. Move down from Move to Sensitivity. Press **Right** to change the value from 1 to 1.2. Use the directional pad and south face button or click the keyboard and mouse binding for firing. Try a gamepad shoulder. The prompt should stay open. Press **F**.
3. Choose the keyboard movement composite. Answer the prompts in order with **I**, **K**, **J**, **L** for up, down, left and right. The caption displays **I/J/K/L**. Close the menu. Press **F** to fire. **W** should leave the character still and **L** should move right.
4. Reopen the menu and use **Reset All**. Close it and move right with **D**. Check the Console for **PS218** during export. The sample’s reset list includes one empty target. Inspect any empty listener in your own scene.
5. Exit Play Mode. [Build a standalone Lens](Build.md) with the native module enabled. To supply keyboard, mouse and gamepad states in Lens Studio use [an input source](Input.md#adapt-an-input-source). The public SDK leaves the sample and scripted test driver out of your build. For glasses, bind a usable gameplay control and keep a separate way to leave the menu.

## What the comparison covers

The test checked the content of all 77 non-metadata sample files against the Input System package. A separate driver supplied keyboard, gamepad and pointer states. It also disabled and re-enabled the sample’s save component to exercise saving and loading without restarting. The [Unity recording](../Validation/remapping.json) and [Simulator report](../Validation/simulator/remapping.json) agree at 25 steps, including a reset with 12 change notifications and 117 label refreshes. The [parameter check](../Validation/simulator/parameters.json) compares 70 values against [Unity](../Validation/parameters.json).

A [second recording](../Validation/simulator/rebinding-shot.json) uses gamepad input to spawn, fire and hit a target. The projectile returns to its pool, 50 particles draw [trails](RibbonFlight.md), then the trails clear. Both runs use scripted input. Check other levels and physical controls separately. See [frame times](Performance.md) and [rendering](Rendering.md#translate-a-forward-shader) for the measurements and tradeoffs.

- **Hands**. Use [XR UI Input Module and poke](UI.md) for spatial controls. A panel poke can press a UI button. To capture a pinch as a game binding, use a hand action and release the selecting pinch first.
- **Devices**. The Lens host receives state snapshots. Test rapid changes, simultaneous pen and mouse input and timing-sensitive touch interactions on your target. [Record input](InputRecording.md) to inspect state changes between updates. For native driver packets or multiple independent physical gamepads, use [Play to Lens](Player.md) with the devices connected to the Editor.
- **Controller feedback**. PS370 flags a DualShock light bar call. The Lens [GameControllerSession](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.GameControllerSession.html) exposes vibration. Use an on-screen indicator for a player color.
