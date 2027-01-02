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
public sealed class TroupeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    GameObject ownerA, ownerB;
    Gamepad a, b;
    InputAction actionA, actionB;

    GameObject Attach(Gamepad target, string usage)
    {
        int at = -1;
        var pads = Gamepad.all;
        for (int i = 0; i < pads.Count; i++)
            if (pads[i] == target) at = i;
        Check(at >= 0, "missing virtual device");
        var node = new GameObject("Owner " + usage);
        node.SetActive(false);
        var assignment = node.AddComponent<CustomDeviceUsages>();
        assignment.gamepadIndex = at;
        assignment.usageTag = usage;
        node.SetActive(true);
        return node;
    }

    void Record()
    {
        Note(a.usages.Count);
        Note(b.usages.Count);
        Note(InputSystem.GetDevice<Gamepad>("Player1") == a);
        Note(InputSystem.GetDevice<Gamepad>("Player2") == b);
        Note(actionA.controls.Count);
        Note(actionB.controls.Count);
        Note(actionA.ReadValue<float>());
        Note(actionB.ReadValue<float>());
        Note(actionA.IsPressed());
        Note(actionB.IsPressed());
        End();
    }
    void Step(bool left, bool right)
    {
        InputSystem.QueueStateEvent(a, new GamepadState().WithButton(GamepadButton.South, left));
        InputSystem.QueueStateEvent(b, new GamepadState().WithButton(GamepadButton.South, right));
        InputSystem.Update();
        Record();
    }

    void Start()
    {
        var mode = InputSystem.settings.updateMode;
        InputSystem.settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        try
        {
            a = InputSystem.AddDevice<Gamepad>();
            b = InputSystem.AddDevice<Gamepad>();
            ownerA = Attach(a, "Player1");
            ownerB = Attach(b, "Player2");
            actionA = new InputAction("Jump", InputActionType.Button, "<Gamepad>{Player1}/buttonSouth");
            actionB = new InputAction("Pass", InputActionType.Button, "<Gamepad>{Player2}/buttonSouth");
            actionA.Enable();
            actionB.Enable();
            Record();
            Step(true, false);
            Check(actionA.IsPressed() && !actionB.IsPressed(), "first player");
            Step(false, true);
            Check(!actionA.IsPressed() && actionB.IsPressed(), "second player");
            ownerB.SetActive(false);
            Step(true, true);
            Check(b.usages.Count == 0 && actionB.controls.Count == 0, "player left");
            ownerB.SetActive(true);
            Step(false, false);
            Step(true, true);
            Check(actionA.IsPressed() && actionB.IsPressed(), "player returned");
            ownerA.SetActive(false);
            ownerB.SetActive(false);
            Step(false, false);
            Check(a.usages.Count == 0 && b.usages.Count == 0, "release both players");
        }
        finally
        {
            if (ownerA) Destroy(ownerA);
            if (ownerB) Destroy(ownerB);
            actionA?.Dispose();
            actionB?.Dispose();
            if (a != null) InputSystem.RemoveDevice(a);
            if (b != null) InputSystem.RemoveDevice(b);
            InputSystem.settings.updateMode = mode;
        }
        complete = true;
    }
}
