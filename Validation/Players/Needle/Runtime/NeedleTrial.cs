using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Samples;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-29200)]
public sealed class NeedleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[4240];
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

    public InputControlVisualizer[] charts;
    Mouse device;
    int tick;
    bool sawPress, sawVector, sawRelease;

    void Awake()
    {
        device = Mouse.current ?? InputSystem.AddDevice<Mouse>();
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        bool primary = tick >= 17 && tick < 19 || tick >= 30 && tick < 50;
        bool secondary = tick >= 22 && tick < 27;
        float u = tick >= 9 && tick < 53 ? (tick % 8) * .125f : 0f;
        float v = tick >= 13 && tick < 48 ? .75f : 0f;
        var state = new MouseState
        {
            position = new Vector2(192 + u * 220, 240 - v * 50),
            delta = new Vector2(u * 5, v * 2), scroll = new Vector2(0, secondary ? 1f : 0f)
        }.WithButton(MouseButton.Left, primary).WithButton(MouseButton.Right, secondary)
         .WithButton(MouseButton.Middle, tick >= 31 && tick < 42);
        InputSystem.QueueStateEvent(device, state);
    }

    void LateUpdate()
    {
        if (complete) return;
        int linked = 0;
        foreach (var chart in charts)
        {
            var c = chart.control;
            Note(c != null);
            if (c == null) continue;
            linked++;
            Note(c.device == device);
            if (c is InputControl<float> axis)
            {
                var value = axis.ReadValue();
                Note(value);
                if (c.name == "leftButton")
                {
                    sawPress |= value > .5f;
                    sawRelease |= sawPress && value == 0;
                }
            }
            else if (c is InputControl<Vector2> pair)
            {
                var v = pair.ReadValue();
                Note(v);
                sawVector |= v.sqrMagnitude > .3f;
            }
        }
        Note(linked);
        Check(linked >= 9, "Missing control binding");
        if (tick % 8 == 0) End();
        if (tick == 64)
        {
            Check(sawPress && sawRelease, "No button cycle");
            Check(sawVector, "No device motion");
            complete = true;
        }
    }
}
