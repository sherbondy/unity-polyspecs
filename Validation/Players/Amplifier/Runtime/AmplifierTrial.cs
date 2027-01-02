using UnityEngine;
using UnityEngine.UI;
using UnityEngine.InputSystem.DualShock;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AmplifierTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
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

    DualShockGamepad pad;
    int packets;
    Vector2 speeds;

    unsafe long? Observe(InputDevice source, InputDeviceCommand* command)
    {
        if (source != pad || command->type != new FourCC('R', 'M', 'B', 'L'))
            return null;
        var p = (float*)command->payloadPtr;
        speeds = new Vector2(p[0], p[1]);
        Note(command->sizeInBytes);
        Note(speeds);
        packets++;
        return InputDeviceCommand.GenericSuccess;
    }

    void Press(string title, int recipients)
    {
        var control = GameObject.Find(title).GetComponent<Button>();
        Check(control.interactable && control.isActiveAndEnabled, "enabled button " + title);
        Note(control.onClick.GetPersistentEventCount());
        Check(control.onClick.GetPersistentEventCount() == recipients, "serialized listeners " + title);
        Check(Gamepad.current == pad, "isolated virtual pad");
        if (Gamepad.current == pad) control.onClick.Invoke();
    }

    void Bank(string label, float amplitude)
    {
        Press(label + " Rumble (Low)", 1);
        Check(speeds == new Vector2(amplitude, 0), "low");
        Press(label + " Rumble (High)", 1);
        Check(speeds == new Vector2(0, amplitude), "high");
        Press(label + " Rumble (Both)", 1);
        Check(speeds == new Vector2(amplitude, amplitude), "both");
        Note(packets);
        End();
    }

    unsafe void Start()
    {
        pad = InputSystem.AddDevice<DualShockGamepad>();
        pad.MakeCurrent();
        InputSystem.onDeviceCommand += Observe;
        try
        {
            Note(Gamepad.current == pad);
            Note(DualShockGamepad.current == pad);
            Note(pad.startButton != null);
            Note(pad.rightShoulder != null);
            Note(pad.ToString().Length > 0);
            End();

            Bank("Low", .2f);
            Bank("Mid", .5f);
            Bank("High", 1);

            // Unity's base DualShockGamepad does not issue native light
            // reports. Inspect UI routing separately from rumble packets.
            Press("Red Button", 1);
            Press("Green Button", 1);
            Press("Blue Button", 1);
            Press("Yellow Button", 1);
            Check(packets == 9, "no extra motor traffic");
            Press("Reset", 2);
            Note(packets);
            Check(packets == 10 && speeds == Vector2.zero, "reset button");
            End();
        }
        finally
        {
            InputSystem.onDeviceCommand -= Observe;
            InputSystem.RemoveDevice(pad);
        }
        complete = true;
    }
}
