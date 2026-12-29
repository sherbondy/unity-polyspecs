using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
using System.Runtime.InteropServices;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-24003)]
public sealed class OctaveTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[4096];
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

    // Queue ordinary low-level reports, including intermediate stick values
    // and diagonal directions. No Bluetooth radio or paired hardware needed.
    [StructLayout(LayoutKind.Explicit, Size = 20)]
    struct Ds3 : IInputStateTypeInfo
    {
        public FourCC format => new FourCC('H', 'I', 'D');
        [FieldOffset(2)] public byte arrows;
        [FieldOffset(3)] public byte keys;
        [FieldOffset(6)] public byte lx;
        [FieldOffset(7)] public byte ly;
        [FieldOffset(8)] public byte rx;
        [FieldOffset(9)] public byte ry;
        [FieldOffset(18)] public byte l;
        [FieldOffset(19)] public byte r;
    }

    [StructLayout(LayoutKind.Explicit, Size = 9)]
    struct Ds4 : IInputStateTypeInfo
    {
        public FourCC format => new FourCC('D', '4', 'V', 'S');
        [FieldOffset(0)] public byte lx;
        [FieldOffset(1)] public byte ly;
        [FieldOffset(2)] public byte rx;
        [FieldOffset(3)] public byte ry;
        [FieldOffset(4)] public byte arrows;
        [FieldOffset(7)] public byte l;
        [FieldOffset(8)] public byte r;
    }

    [StructLayout(LayoutKind.Explicit, Size = 9)]
    struct Ds5 : IInputStateTypeInfo
    {
        public FourCC format => new FourCC('D', 'S', 'V', 'S');
        [FieldOffset(0)] public byte lx;
        [FieldOffset(1)] public byte ly;
        [FieldOffset(2)] public byte rx;
        [FieldOffset(3)] public byte ry;
        [FieldOffset(4)] public byte l;
        [FieldOffset(5)] public byte r;
        [FieldOffset(6)] public byte arrows;
    }

    [StructLayout(LayoutKind.Explicit, Size = 7)]
    struct Pro : IInputStateTypeInfo
    {
        public FourCC format => new FourCC('S', 'P', 'V', 'S');
        [FieldOffset(0)] public byte lx;
        [FieldOffset(1)] public byte ly;
        [FieldOffset(2)] public byte rx;
        [FieldOffset(3)] public byte ry;
        [FieldOffset(4)] public byte arrows;
        [FieldOffset(5)] public byte triggers;
    }

    Gamepad[] pads = new Gamepad[4];
    Gamepad extra;
    InputAction down, report;
    int starts, presses, cancels, messages;
    readonly byte[] directions = { 1, 3, 2, 6, 4, 12, 8, 9, 0 };
    readonly byte[] axes = { 128, 0, 255, 38, 64, 191, 217, 134, 128 };

    void Awake()
    {
        pads[0] = (Gamepad)InputSystem.AddDevice("DualShock3GamepadHID");
        pads[1] = (Gamepad)InputSystem.AddDevice("DualShock4GamepadHID");
        pads[2] = (Gamepad)InputSystem.AddDevice("DualSenseGamepadHID");
        pads[3] = (Gamepad)InputSystem.AddDevice("SwitchProControllerHID");
        down = new InputAction("Fire", InputActionType.Button, "<Gamepad>/buttonSouth");
        report = new InputAction("Report", InputActionType.PassThrough, "<Gamepad>/buttonSouth");
        down.started += OnStart;
        down.performed += OnPress;
        down.canceled += OnCancel;
        report.performed += OnMessage;
        down.Enable();
        report.Enable();
    }

    void OnStart(InputAction.CallbackContext ctx) => ++starts;
    void OnPress(InputAction.CallbackContext ctx) => ++presses;
    void OnCancel(InputAction.CallbackContext ctx) => ++cancels;
    void OnMessage(InputAction.CallbackContext ctx) => ++messages;

    void Submit(int step, bool held)
    {
        byte bits = directions[step], x = axes[step], y = axes[8 - step];
        byte a = (byte)(step * 30), b = (byte)(255 - a), hat = (byte)(step | (held ? 32 : 0));
        InputSystem.QueueStateEvent(pads[0], new Ds3 { lx = x, ly = y, rx = y, ry = x,
            arrows = (byte)(bits << 4), keys = 0, l = a, r = b });
        InputSystem.QueueStateEvent(pads[1], new Ds4 { lx = x, ly = y, rx = y, ry = x,
            arrows = (byte)step, l = a, r = b });
        InputSystem.QueueStateEvent(pads[2], new Ds5 { lx = x, ly = y, rx = y, ry = x,
            arrows = hat, l = a, r = b });
        InputSystem.QueueStateEvent(pads[3], new Pro { lx = x, ly = y, rx = y, ry = x,
            arrows = bits, triggers = (byte)(step % 4 << 4) });
    }

    void Observe(Gamepad pad)
    {
        Note(pad.added);
        Note(pad.leftStick.ReadValue());
        Note(pad.rightStick.ReadValue());
        Note(pad.leftStick.ReadUnprocessedValue());
        Note(pad.leftStick.x.ReadValue());
        Note(pad.leftStick.y.ReadValue());
        Note(pad.leftStick.up.ReadValue());
        Note(pad.leftStick.down.ReadValue());
        Note(pad.leftStick.left.ReadValue());
        Note(pad.leftStick.right.ReadValue());
        Note(pad.dpad.ReadValue());
        Note(pad.dpad.x.ReadValue());
        Note(pad.dpad.y.ReadValue());
        Note(pad.dpad.up.isPressed);
        Note(pad.dpad.right.isPressed);
        Note(pad.dpad.down.isPressed);
        Note(pad.dpad.left.isPressed);
        Note(pad.leftTrigger.ReadValue());
        Note(pad.rightTrigger.ReadValue());
        Note(pad.leftTrigger.isPressed);
        Note(pad.rightTrigger.isPressed);
        Note(pad.buttonSouth.isPressed);
        Note(pad.buttonSouth.wasPressedThisFrame);
        Note(pad.buttonSouth.wasReleasedThisFrame);
    }

    void Update()
    {
        if (complete) return;
        if (stage == 11)
        {
            extra = InputSystem.AddDevice<Gamepad>();
            InputSystem.QueueStateEvent(extra, new GamepadState
            {
                leftStick = new Vector2(0, .925f), rightStick = new Vector2(-.125f, 0)
            });
        }
        if (stage == 12)
        {
            Note(extra.leftStick.ReadValue()); Note(extra.rightStick.ReadValue());
            Note(extra.leftStick.y.ReadValue()); Note(extra.rightStick.x.ReadValue());
            InputSystem.RemoveDevice(extra);
        }
        if (stage == 14) foreach (var pad in pads) InputSystem.ResetDevice(pad, true);
        if (stage == 15) foreach (var pad in pads) InputSystem.RemoveDevice(pad);
        if (stage != 15)
        {
            for (int i = 0; i < pads.Length; i++)
            {
                var pad = pads[i];
                Observe(pad);
                if (stage >= 1 && stage <= 9)
                {
                    int bits = directions[stage - 1];
                    Check(pad.dpad.up.isPressed == ((bits & 1) != 0) &&
                        pad.dpad.right.isPressed == ((bits & 2) != 0) &&
                        pad.dpad.down.isPressed == ((bits & 4) != 0) &&
                        pad.dpad.left.isPressed == ((bits & 8) != 0), "D-pad direction");
                }
            }
        }
        else
        {
            foreach (var pad in pads) Note(pad.added);
        }
        Note(starts); Note(presses); Note(cancels); Note(messages);
        Note(down.IsPressed()); Note(down.WasReleasedThisFrame()); Note(down.WasPressedThisFrame());
        Note(down.activeControl == pads[2].buttonSouth);
        if (stage >= 10 && stage <= 12)
        {
            Check(presses == 1 && cancels == 0 && down.activeControl == pads[2].buttonSouth, "Retained control and phase");
            Check(down.IsPressed() == (stage == 10), "Pressed flag after binding resolution");
        }
        if (stage == 13) Check(!down.IsPressed() && cancels == 1, "Button released");
        if (stage < 9) Submit(stage, false);
        if (stage == 9) Submit(8, true);
        if (stage == 12) Submit(8, false);
        End();
        if (stage == sections.Length) { complete = true; report.Dispose(); down.Dispose(); }
    }
}
