using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HotkeysTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[28];
    public float[] samples = new float[6000];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    InputActionAsset controls;
    InputActionMap map;
    InputAction slot, steer;
    InputActionReference reference;
    Keyboard local, remote;
    int fired, canceled, resets, changes, tick;
    bool ordered = true;
    float magnitude;

    void Start()
    {
        local = InputSystem.AddDevice<Keyboard>();
        remote = InputSystem.AddDevice<Keyboard>();
        controls = ScriptableObject.CreateInstance<InputActionAsset>();
        map = controls.AddActionMap("Deck");
        slot = map.AddAction("Select", InputActionType.Button, expectedControlLayout: "Button");
        slot.AddBinding("<Keyboard>/digit1", groups: "Port");
        slot.AddBinding("<Keyboard>/enter", groups: "Starboard");
        steer = map.AddAction("Rudder", InputActionType.Value);
        steer.AddCompositeBinding("1DAxis").With("Negative", "<Keyboard>/a").With("Positive", "<Keyboard>/d");
        slot.Rename("Confirm");
        reference = InputActionReference.Create(slot);
        InputAction live = reference;
        Check(live == slot && controls.FindAction("Deck/Confirm") == slot, "Action name and reference");
        controls.devices = new[] { local };
        slot.performed += OnSelect;
        slot.canceled += OnRelease;
        InputSystem.onActionChange += Changed;
        controls.Enable();
    }
    void OnSelect(InputAction.CallbackContext ctx)
    {
        fired++;
        ordered &= ctx.startTime <= ctx.time;
        magnitude = ctx.ReadValue<float>();
    }
    void OnRelease(InputAction.CallbackContext ctx) { canceled++; }
    void Changed(object source, InputActionChange change)
    {
        if (ReferenceEquals(source, controls) || ReferenceEquals(source, map) ||
            ReferenceEquals(source, slot) || ReferenceEquals(source, steer)) changes++;
    }
    void Reassign()
    {
        controls.Disable();
        using (var op = slot.PerformInteractiveRebinding(0).WithExpectedControlType("Button")
            .WithTimeout(4).OnCancel(_ => resets++))
        {
            op.Start();
            Note(op.expectedControlType == "Button"); Note(op.timeout);
            op.Cancel();
            Note(op.canceled); Note(op.completed); Note(op.started);
        }
        Check(resets == 1, "One cancellation");
        controls.Enable();
    }

    void Update()
    {
        if (complete) return;
        int n = ++tick;
        switch (n)
        {
            case 5: controls.devices = new[] { remote }; break;
            case 9: controls.devices = new[] { local, remote }; break;
            case 11: controls.bindingMask = InputBinding.MaskByGroups("Port"); break;
            case 14: controls.bindingMask = InputBinding.MaskByGroups("Starboard"); break;
            case 17: controls.bindingMask = null; break;
            case 19: Reassign(); break;
            case 21: controls.devices = new InputDevice[0]; break;
            case 24: controls.devices = new[] { local }; break;
        }
        var events = n % 6 == 1 ? new KeyboardState(Key.Digit1, Key.LeftShift, Key.D)
            : n % 6 == 2 ? new KeyboardState(Key.Digit2, Key.Digit3, Key.Digit4, Key.A)
            : n % 6 == 3 ? new KeyboardState(Key.Digit5, Key.Digit6, Key.Digit7, Key.W)
            : n % 6 == 4 ? new KeyboardState(Key.Enter) : new KeyboardState();
        InputSystem.QueueStateEvent(local, events);
        InputSystem.QueueStateEvent(remote, n % 5 == 0 ? new KeyboardState(Key.Digit1) :
            n % 5 == 2 ? new KeyboardState(Key.Enter) : new KeyboardState());

        Note(local.anyKey.isPressed); Note(local.imeSelected.isPressed);
        Note(local.leftShiftKey.isPressed); Note(local.wKey.isPressed); Note(local.dKey.isPressed);
        Note(local.digit1Key.isPressed); Note(local.digit2Key.isPressed); Note(local.digit3Key.isPressed);
        Note(local.digit4Key.isPressed); Note(local.digit5Key.isPressed); Note(local.digit6Key.isPressed);
        Note(local.digit7Key.isPressed); Note(local.enterKey.isPressed);
        Note(remote.anyKey.isPressed);
        Note(controls.devices.HasValue ? controls.devices.Value.Count : -1);
        Note(controls.bindingMask.HasValue);
        Note(controls.bindingMask.HasValue && controls.bindingMask.Value.groups == "Starboard");
        int total = 0;
        foreach (var binding in steer.bindings)
        {
            Note(binding.isComposite); Note(binding.isPartOfComposite); Note(binding.name == "Negative");
            total++;
        }
        Note(total); Note(map.name == "Deck");
        int actionCount = 0;
        foreach (var action in controls) { Note(action == slot); actionCount++; }
        Check(actionCount == 2, "Two actions");
        Note(fired); Note(canceled); Note(magnitude); Note(ordered); Note(changes);
        Note(slot.controls.Count); Note((int)slot.phase); Note(slot.IsPressed()); Note(steer.ReadValue<float>());
        End();
        if (stage == sections.Length)
        {
            Check(fired > 0 && canceled > 0 && ordered, "Input events");
            complete = true;
            InputSystem.onActionChange -= Changed;
            controls.Disable();
            slot.performed -= OnSelect; slot.canceled -= OnRelease;
            InputSystem.RemoveDevice(local); InputSystem.RemoveDevice(remote);
            Destroy(reference); Destroy(controls);
        }
    }
}
