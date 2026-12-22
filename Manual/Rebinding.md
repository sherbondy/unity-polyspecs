# Rebind an action

Give an existing action a new control without editing the project asset. Try the exported C# picker here, then connect the same script to a Unity settings menu.

## Try the picker

Press **Space** to launch once. Choose **Change control**, then select **Right pinch**. The label should change and the launch count should stay put. Try the left hand, then the right. Save the binding, switch back to Space and reload your save.

The example runs the exported C# component in your browser. Buttons supply simulated input. A save lasts until you reload the page. No camera, microphone or connected glasses are needed.

For a menu with directional navigation, a sensitivity slider and a movement composite, [follow the Unity Rebinding UI sample](InputMenus.md).

## Choose the owner

- For an existing [project-wide action](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/about-project-wide-actions.html), use [InputSystem.actions](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-inputsystem--actions). Its maps start enabled. Guard against a missing project asset.
- With [PlayerInput](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-playerinput), find the action on `playerInput.actions`. A player can have its own copy. Keep the settings action on a separate map so disabling gameplay does not disable the menu.
- The example below owns one **Button** action for its lifetime. Use a separate asset if your game already manages a shared map.

## Wire up the menu

1. Create an Input Actions asset. Add a map named **Flight**, a **Button** action named **Launch**, and one binding with the path `<Keyboard>/space`. Keep it at index zero. Save the asset.
2. Save the script as `ControlPicker.cs`. Attach it to an active object and assign the **Flight / Launch** reference to **Target**. Optionally assign a legacy uGUI Text for the status.
3. Create [world-space buttons](UI.md) and connect **On Click** to `Choose`, `Cancel`, `Save`, `Load` and `Defaults`. Keep the menu usable with a second input, such as direct poke. On glasses, release the selecting hand and pinch again to choose a control.
4. Check the label, the count and the active map in Play Mode. Export a standalone Lens and repeat in [Lens Studio](Start.md). For an ordinary controller or keyboard snapshot see [input sources](Input.md#adapt-an-input-source).

```csharp
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;
using Operation = UnityEngine.InputSystem.InputActionRebindingExtensions.RebindingOperation;

public sealed class ControlPicker : MonoBehaviour
{
    public InputActionReference target;
    public Text status;
    public string caption;
    public int launches;
    public bool waiting;
    InputAction action;
    Operation capture;
    string key;

    void OnEnable()
    {
        action = target.action;
        key = "launch." + action.id.ToString();
        action.performed += Launch;
        Load();
        action.Enable();
    }

    void Launch(InputAction.CallbackContext context)
    {
        launches++;
        Show();
    }

    public void Choose()
    {
        if (waiting) return;
        action.Disable();
        capture = action.PerformInteractiveRebinding(0)
            .WithCancelingThrough("<Keyboard>/escape")
            .WithTimeout(10)
            .OnCancel(Finish)
            .OnComplete(Finish);
        waiting = true;
        Show();
        capture.Start();
    }

    void Finish(Operation operation)
    {
        capture = null;
        waiting = false;
        operation.Dispose();
        if (isActiveAndEnabled) action.Enable();
        Show();
    }

    public void Cancel() { capture?.Cancel(); }

    public void Save()
    {
        if (waiting) return;
        PlayerPrefs.SetString(key, action.SaveBindingOverridesAsJson());
        PlayerPrefs.Save();
    }

    public void Load()
    {
        if (waiting) return;
        var json = PlayerPrefs.GetString(key, "");
        if (json.Length == 0) action.RemoveAllBindingOverrides();
        else action.LoadBindingOverridesFromJson(json);
        Show();
    }

    public void Defaults()
    {
        if (waiting) return;
        action.RemoveAllBindingOverrides();
        Show();
    }

    void Show()
    {
        var path = action.bindings[0].effectivePath;
        caption = waiting ? "Listening…" :
            path == "<HandInteraction>{LeftHand}/pinchTouched" ? "Left pinch" :
            path == "<HandInteraction>{RightHand}/pinchTouched" ? "Right pinch" :
            action.GetBindingDisplayString(0);
        if (status != null) status.text = caption + "  /  " + launches;
    }

    void OnDisable()
    {
        Cancel();
        action.performed -= Launch;
        action.Disable();
    }
}
```

**Defaults** clears the active override. Use **Save** afterwards to replace the saved selection. [PlayerPrefs](https://polyspecs.dev/bindings/unityengine/#type-playerprefs) is local to the Lens. Store only non-sensitive settings. Keep the original action and binding IDs stable across builds. A new ID will not match a previous record.

## Follow a binding through the bridge

| Inspect | What to look for |
| --- | --- |
| [InputBinding](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-inputbinding) | `path` is the authored path. `effectivePath` includes the override. An empty override disables a binding. Remove the override to restore the original. |
| [Binding operations](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-inputactionrebindingextensions) | Apply by action index, path or group. `AddBinding` returns a map index. `action.ChangeBinding` uses an index within that action. They can differ on interleaved maps. |
| [RebindingOperation](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-inputactionrebindingextensions-rebindingoperation) | Disable the target first. Dispose on completion and cancellation. Bind one part of a composite at a time. Use an explicit cancel path for a Button. |
| [InputAction](https://polyspecs.dev/bindings/unityengine-inputsystem/#type-inputsystem-inputaction) | Check `enabled`, `activeControl` and `WasPerformedThisFrame()`. A captured button stays suppressed through release. A previously held button normally waits for a change when re-enabled. |
| [Unity binding guide](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/bindings.html) | Use the binding ID to find a saved override. Apply and remove it on the same action graph the player reads. |

## Route PlayerInput notifications

A [PlayerInput component](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/player-input-component.html) with **Send Messages** routes a **Move** action to `OnMove(InputValue value)` on that object. Read `value.Get<Vector2>()` inside the callback. The value expires when the callback returns. **Broadcast Messages** also reaches active descendants. Both message modes deliver performed actions and a final canceled value for a **Value** action.

For **Invoke Unity Events**, assign the target and method in the Inspector. For **Invoke C Sharp Events**, subscribe to `player.onActionTriggered` and unsubscribe on disable. Both can observe started, performed and canceled phases. `DeactivateInput()` leaves the chosen map selected. Disabling the component ends that selection. Re-enabling starts the default map.

## Pair a local player

Start with distinct control schemes, such as **Keyboard** and **Gamepad**. In each player prefab set a default action map and, if needed, a default scheme. Resolve actions on each player's own `actions` property. Players made from the same prefab can have different maps enabled and different devices.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;

public static class Lobby
{
    public static PlayerInput Join(GameObject prefab, InputDevice device)
    {
        return PlayerInput.Instantiate(prefab, pairWithDevice: device);
    }
}
```

Check `player.devices`, `player.currentControlScheme` and `player.hasMissingRequiredDevices` after joining. To change the active map, call `SwitchCurrentActionMap`. Listen for device loss and recovery before offering a reconnect prompt. For direct pairing, see Unity’s [InputUser API](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.Users.InputUser.html).

The [pairing test](../Validation/simulator/pairing.json) covers prefab joins, four notification modes, device changes, replacing an action asset at runtime and registered C# processors. Its two players use distinct logical devices. [PlayerInputManager](Multiplayer.md#join-a-local-game) supports automatic and manual joins, separate logical controllers and split camera layouts. The experimental Bluetooth path supplies one physical gamepad. Attach the [UI input module](InputMenus.md#connect-the-actions) to a single active EventSystem. Use Play to Lens for simultaneous per-player EventSystems or devices that need a custom driver.

## Keep two keyboards separate

A path such as `<Keyboard>/space` matches a control layout. In a local two-player game, keep the action map scoped to the player's devices. To save a binding to the exact selected device, call `WithoutGeneralizingPathOfSelectedControl()` on the rebinding operation. If that device disappears, offer the player another binding. A device name can change after reconnecting.

1. Disable the action before starting. Set a cancel control with `WithCancelingThrough` and exclude controls such as `anyKey` that should never win.
2. When several controls respond, inspect the candidates in `OnPotentialMatch`. Complete or cancel the operation explicitly if you handle candidate selection yourself. Check that a button held when the picker opened has returned to rest.
3. Re-enable the action on both completion and cancellation. Dispose the operation, save the override JSON and test loading it into the original map. Press the same key on both devices.

[ReassignTrial.cs](../Validation/Runtime/Clients/ReassignTrial.cs) runs the exact-device and generalized paths in a single map. Compare [the signed recording](../Validation/simulator/reassign.json) with the [candidate and timeout tests](../tests/device-state.test.mjs) when tracking an unexpected winner.

## Test coverage and limits

- The [Rebinding UI comparison](InputMenus.md#what-the-comparison-covers) tests the full Input System 6.7.0 sample scene through 25 menu and gameplay checkpoints.
- The [standalone comparison](../Validation/simulator/remap.json) checks 45 values, 28 labels and four operations against Unity Play Mode. The [notification comparison](../Validation/simulator/routes.json) covers 30 frames in each of the four modes.
- The [sample integration](../Validation/simulator/actions.json) uses Unity’s unchanged **RebindActionUI**, **ProjectWideActionsExample** and four **2D Tech Demos** scripts in a small test scene. It switches a button between keyboard, gamepad and a simulated right pinch. A [separate comparison](../Validation/rebinding.json) replays the keyboard path against Unity at 30, 60, 120 and mixed rates. Each run matches the saved JSON and 17 observations, including label, press and release counts. No third-party scenes or art are in the SDK.
- The [picker replay](../Validation/simulator/kit-picker.json) exercises this guide with the installed packages. These reports cover the Simulator. Verify physical fit, input latency and save persistence on glasses.
- Standalone samples input once per frame. It supports the [listed devices and processors](Input.md), common button and stick candidates, group and path masks and explicit device pairing. Keyboard and mouse input need an adapter. A panel poke remains a UI pointer. A captured hand pinch keeps its side.
- Test custom layouts, overlapping controls and exact timing in Unity. Automatic join management and arbitrary device event streams require [Play to Lens](Player.md). Use serialized assets when saved overrides must survive changes to the order of runtime action creation.
