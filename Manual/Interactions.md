# Tap, hold and custom bindings

Use a quick tap to pick up an item and a longer press to inspect it. Both gestures can share a single Input Action. Keep that decision in your Unity code so a gamepad, a key or an XR select control can drive the same behavior.

## Follow a press through two interactions

Select **Quick tap**, then **Handoff**. At the handoff, the tap window has closed and the hold is already partway through its timer. Move ahead one frame to see the hold perform. Switch to **Trigger** to compare two press points, **Double tap** to see a pair arrive too late or **Stick sweep** to compare XRI direction changes.

The replay uses a deliberately short 29 ms tap and 54 ms hold to expose individual steps in automated tests. Each column represents a 20 ms input update. For a player, start with longer windows and test them with real input on SPECS.

## Give an action two outcomes

1. Open your Input Actions asset and create a **Button** action named **Use**.
2. Add a binding such as `<Gamepad>/buttonSouth`. On the binding, add **Tap** first, then **Hold**. Try 0.2 seconds for Tap and 0.45 seconds for Hold.
3. Assign the action to your component. If PlayerInput already enables its map, subscribe to the action on the live player instance.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Interactions;

public sealed class InspectItem : MonoBehaviour
{
    public InputActionReference use;

    void OnEnable()
    {
        use.action.performed += OnUse;
        use.action.Enable();
    }

    void OnDisable()
    {
        use.action.performed -= OnUse;
        use.action.Disable();
    }

    void OnUse(InputAction.CallbackContext eventData)
    {
        if (eventData.interaction is TapInteraction)
            Debug.Log("Pick up");
        else if (eventData.interaction is HoldInteraction)
            Debug.Log("Inspect");
    }
}
```

This component owns the action’s lifetime. If another component owns it, leave enabling and disabling to that component. Avoid executing gameplay in `started` when the outcome depends on the timer. The first interaction can cancel and the next can start during the same input update.

Read `GetTimeoutCompletionPercentage()` while the action is active to drive a progress ring. The value belongs to the interaction currently driving the action. It can jump when control changes. For a one-frame effect, check `WasPerformedThisFrame()` or subscribe to `performed`. A hold can remain in the performed phase across many frames.

## Choose a press point

Unity 6.7 looks for the first **Press** interaction with a positive press point on the active binding. Otherwise it uses the button’s own press point or the project default. The action’s release threshold is a fraction of that press point. This keeps a slightly noisy trigger from releasing immediately.

For example, give the binding a press point of 0.7 and the underlying button 0.8. At 0.75, `action.IsPressed()` is true and `button.isPressed` is false. Binding processors can also change the value returned by `ReadValue<float>()`. Log the action phase, control and processed value together when diagnosing a difference.

## Keep a turn inside a sector

On a Vector2 action, add the XR Interaction Toolkit’s **Sector** interaction. Select **North**, push the stick up, sweep right and return to the top without releasing it. In **Stick sweep**, compare what stays performed.

| Sweep behavior | Leaves north | Comes back | Starts east and enters north |
| --- | --- | --- | --- |
| Locked | Stays on | Stays on | Stays off |
| Allow Reentry | Turns off | Turns on | Stays off |
| Disallow Reentry | Turns off | Stays off | Stays off |
| History Independent | Turns off | Turns on | Turns on |

The recording runs XRI’s own Sector interaction, including a fifth action with **Tap** before **Sector**. Include the XR Interaction Toolkit in your project to use this behavior. A stick can stay pressed while the sector has stopped performing.

## Share a button between actions

A menu and the player can listen to the same button. To open an item without also jumping, put **Select** and **Jump** in the same Input Action asset. Open **Edit / Project Settings / Input System Package / Improved Shortcut Support** and enable [Priority Consumption](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/shortcut-support-settings.html).

Set the higher [Priority](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputAction.html#UnityEngine_InputSystem_InputAction_Priority) on the action that should get the first chance to perform. The following method expects the gameplay and inventory maps to exist. Call it before enabling those maps.

```csharp
using UnityEngine.InputSystem;

public static class InventoryControls
{
    public static void Configure(InputActionAsset controls)
    {
        controls.FindAction("Gameplay/Jump", true).Priority = 1;
        controls.FindAction("Inventory/Select", true).Priority = 12;
    }
}
```

Choose **Shared button** in the recording. A lit column means the action performed during that update. At **One winner**, Select receives the press. At **Tie**, Select and Confirm both have priority 12, so both perform. The clone has a separate action state and still sees its own press. A duplicate, independently enabled action can cause a second response.

Choose **Two bindings**, then **Two controls**. Charge receives the trigger change. Pick listens to both the trigger and a second button, so it can still perform when the button changes. Disable the whole map if you want every control to stop responding.

If your project uses **Complexity Consumption** with action priority off, the composite gets a chance before a simple binding. See Unity’s [binding conflicts guide](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/binding-conflicts.html). Check simultaneous button changes in your own action maps, especially when mixing modifiers with taps and holds.

## Find the source control

Use [InputControlPath](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputControlPath.html) to inspect a path and [device usages](Rebinding.md) to distinguish roles. The exporter takes a snapshot of supported layout names, child controls, aliases and usages from the installed Input System. A matching layout still needs a [source of samples](Input.md#adapt-an-input-source) on the Lens.

```csharp
using (var sticks = InputSystem.FindControls<StickControl>("<Gamepad>/*"))
{
    for (int i = 0; i < sticks.Count; ++i)
        Debug.Log(sticks[i].path);
}
```

Import `UnityEngine.InputSystem.Controls` for `StickControl`. Test a binding with no matching device as well as one reporting a zero value. An optional control can disappear when you change device usage.

## Combine parts in C#

A [binding composite](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputBindingComposite-1.html) combines controls into one value. Use named parts for the controls, public fields for numeric parameters, and typed reads in the composite. This one combines a trigger and a boost button.

```csharp
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Layouts;

public sealed class ThrottleComposite : InputBindingComposite<float>
{
    [InputControl(layout = "Axis")] public int pedal;
    [InputControl(layout = "Button")] public int boost;
    public float gain = 1.5f;

    public override float ReadValue(ref InputBindingCompositeContext context)
    {
        float value = context.ReadValue<float>(pedal);
        return context.ReadValueAsButton(boost) ? value * gain : value;
    }

    public override float EvaluateMagnitude(ref InputBindingCompositeContext context)
        => context.EvaluateMagnitude(pedal);
}
```

Register it once in player startup code, before enabling the action. The control names in `With` refer to fields on the composite.

```csharp
InputSystem.RegisterBindingComposite<ThrottleComposite>();
var drive = new InputAction("Drive");
drive.AddCompositeBinding("Throttle(gain=1.25)")
     .With("pedal", "<Gamepad>/rightTrigger")
     .With("boost", "<Gamepad>/buttonSouth");
drive.Enable();
```

Keep the action in your component and dispose it when finished. For a part with multiple controls, the typed read can return the selected control via `out` or use an `IComparer<T>` to select a value. The [dual drive example](../Validation/Runtime/CompositeBindingsTrial.cs) also checks inherited fields, setup and parameter changes while driving.

## Write a timed interaction

Use an [interaction](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/Interactions.html) to decide when a value counts. Implement `IInputInteraction<T>` with `Process` and `Reset`. Register the type with `InputSystem.RegisterInteraction<ChargeInteraction>()` and use its name on the binding. Include registration in player code even if the Editor already recognizes the name.

In the [two-stage example](../Validation/Runtime/InteractionQueueTrial.cs), the interaction starts on a press, sets a total duration and schedules its first timeout. At the first timeout it schedules another. At the second it performs and stays performed until release. An early release cancels the action. Clear per-press state in `Reset`. Read the [interaction context](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputInteractionContext.html) during `Process` and avoid retaining it across updates.

## Check the result

- [Shared controls](../Validation/simulator/shortcut.json) compare 13 actions over 40 updates, including priorities, held values, clones, callbacks and resets.
- [Path queries](../Validation/simulator/controlpaths.json) compare names, aliases, usages, lookups and a live binding change.
- [Composite bindings](../Validation/simulator/compositebindings.json) compare 16 button combinations, value types and callback values.
- [Timed interactions](../Validation/simulator/interactionqueue.json) compare 16 actions over 36 input updates, including XRI sweep policies, tap, hold, press, slow tap, multi-tap and custom callbacks.

The tests use the Unity Input System and a signed Lens in the Simulator. A Lens samples controls each frame. Changes between samples can collapse into a single reading. For short windows, test on glasses at the game’s actual frame rate. Use typed composite reads. Raw pointer buffers and custom device drivers are outside this path.
