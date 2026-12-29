using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.OnScreen;
using Phase = UnityEngine.InputSystem.TouchPhase;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TouchpadTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    public OnScreenStick left, right;
    public OnScreenButton keys;
    Touchscreen panel;
    Vector2 origin;
    int tick;
    bool sawLeft, sawRight, sawKeys, sawButtons, overlap;

    void Awake() => panel = InputSystem.AddDevice<Touchscreen>();

    void Touch(int id, Phase phase, float x, float y)
    {
        InputSystem.QueueStateEvent(panel, new TouchState {
            touchId = id, phase = phase, position = origin + new Vector2(x, y)
        });
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        if (tick == 6) origin = new Vector2(Screen.width * .5f, Screen.height * .5f);
        switch (tick)
        {
            case 9: Touch(1, Phase.Began, -141, -119); break;
            case 17: Touch(1, Phase.Moved, -111, -99); break;
            case 21: Touch(1, Phase.Moved, -86, -84); break;
            case 25: Touch(2, Phase.Began, 122, 172); break;
            case 29: Touch(2, Phase.Ended, 122, 172); break;
            case 33: Touch(3, Phase.Began, 122, -129); break;
            case 35: Touch(3, Phase.Moved, 97, -99); break;
            case 37: Touch(1, Phase.Moved, -186, -119); break;
            case 41: Touch(1, Phase.Ended, -186, -119); break;
            case 45: Touch(3, Phase.Ended, 97, -99); break;
            case 49: Touch(4, Phase.Began, 122, 27); break;
            case 57: Touch(5, Phase.Began, 197, 102); break;
            case 61: Touch(5, Phase.Ended, 197, 102); break;
            case 62: Touch(4, Phase.Ended, 122, 27); break;
            case 65: Touch(6, Phase.Began, 47, 102); break;
            case 67: Touch(7, Phase.Began, 122, 172); break;
            case 73: Touch(6, Phase.Ended, 47, 102); break;
            case 75: Touch(7, Phase.Ended, 122, 172); break;
            case 81: Touch(8, Phase.Began, 122, -129); break;
            case 82: Touch(9, Phase.Began, 47, 102); break;
            case 83: Touch(8, Phase.Moved, 170, -150); break;
            case 86: Touch(8, Phase.Canceled, 170, -150); Touch(9, Phase.Canceled, 47, 102); break;
        }
    }

    void LateUpdate()
    {
        if (complete) return;
        var pad = left.control.device as Gamepad;
        var keyboard = keys.control.device as Keyboard;
        Check(pad != null && keyboard != null, "Virtual devices");
        Check(right.control.device == pad, "Shared gamepad");
        var a = pad.leftStick.ReadValue();
        var b = pad.rightStick.ReadValue();
        bool x = pad.buttonWest.isPressed, y = pad.buttonNorth.isPressed;
        bool one = keyboard.aKey.isPressed, two = keyboard.bKey.isPressed;
        Note(a); Note(b); Note(x); Note(y); Note(one); Note(two);
        Note(((RectTransform)left.transform).anchoredPosition);
        Note(((RectTransform)right.transform).anchoredPosition);
        Note(panel.primaryTouch.press.isPressed);
        if (a.sqrMagnitude > .025f) sawLeft = true;
        if (b.sqrMagnitude > .025f) sawRight = true;
        overlap |= y && a.sqrMagnitude > .025f;
        sawKeys |= one && two;
        sawButtons |= x && y;
        if (tick % 8 == 0) End();
        if (tick == 96)
        {
            Check(sawLeft && sawRight, "Missing stick movement");
            Check(sawKeys && sawButtons && overlap, "Overlapping controls");
            Check(!x && !y && !one && !two && a == Vector2.zero && b == Vector2.zero, "Controls still held");
            complete = true;
        }
    }
}
