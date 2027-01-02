using UnityEngine;
using System.Runtime.InteropServices;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.Layouts;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FeederTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[2048];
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

    Keyboard keys;
    CustomDevice device;
    InputAction throttle;

    void Move(int expected, params Key[] pressed)
    {
        // The sample reads Keyboard.current in OnUpdate, before queued
        // changes are applied. Use two ordinary manual updates so the next
        // poll sees the new keyboard state.
        InputSystem.QueueStateEvent(keys, new KeyboardState(pressed));
        InputSystem.Update();
        InputSystem.Update();
        int buttons = (device.firstButton.isPressed ? 1 : 0) |
            (device.secondButton.isPressed ? 2 : 0) | (device.thirdButton.isPressed ? 4 : 0);
        Note(buttons);
        Check(buttons == expected, "keyboard buttons");
        Note(device.stick.x.ReadValue());
        Note(device.stick.y.ReadValue());
        Note(device.stick.up.ReadValue());
        Note(device.stick.down.ReadValue());
        Note(device.stick.left.ReadValue());
        Note(device.stick.right.ReadValue());
        var stick = device.stick.ReadValue();
        Note(stick);
        var speed = throttle.ReadValue<Vector2>();
        Note(speed);
        Note((int)throttle.phase);
        Note(CustomDevice.current == device);
        Check((expected & 1) == 0 ? speed.sqrMagnitude < .0001f :
            (speed - stick * .625f).sqrMagnitude < .0001f, "composite speed");
        End();
    }

    void Start()
    {
        var mode = InputSystem.settings.updateMode;
        InputSystem.settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        try
        {
            // Use the layout matcher installed by the original sample.
            keys = InputSystem.AddDevice<Keyboard>();
            keys.MakeCurrent();
            device = (CustomDevice)InputSystem.AddDevice(new InputDeviceDescription
                { interfaceName = "Custom", product = "Sample Product" });
            Check(device != null && CustomDevice.current == device, "registered layout");
            Check(device.firstButton != null && device.stick != null, "finish setup");
            Note(device.description.interfaceName == "Custom");
            Note(device.description.product == "Sample Product");
            Note(device.firstButton.displayName == "First Button");
            Note(device.stick.displayName == "Main Stick");
            Note(device.stateBlock.sizeInBits);

            InputSystem.RegisterBindingComposite<CustomComposite>("thrust");
            throttle = new InputAction("Drive", InputActionType.Value, expectedControlType:"Vector2");
            throttle.AddCompositeBinding("thrust(scaleFactor=0.625)")
                .With("multiplier", "<CustomDevice>/firstButton").With("stick", "<CustomDevice>/stick");
            throttle.Enable();
            Note(throttle.bindings.Count);
            Note(throttle.enabled);
            End();

            Move(0);
            Move(1, Key.D, Key.Digit1);
            Move(3, Key.W, Key.A, Key.Digit1, Key.Digit2);
            Move(4, Key.S, Key.Digit3);
            Move(7, Key.D, Key.S, Key.Digit1, Key.Digit2, Key.Digit3);
            Move(0, Key.D, Key.A, Key.S, Key.W);
            Move(0);
        }
        finally
        {
            throttle?.Dispose();
            if (device != null) InputSystem.RemoveDevice(device);
            if (keys != null) InputSystem.RemoveDevice(keys);
            InputSystem.settings.updateMode = mode;
        }
        Note(CustomDevice.current == null);
        Note(device.added);
        Check(CustomDevice.current == null && !device.added, "remove device");
        End();
        complete = true;
    }
}
