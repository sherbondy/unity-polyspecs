using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ArpeggioTrial : MonoBehaviour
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

    XRInputButtonReader manual;
    int frames;

    void Observe(XRInputButtonReader item)
    {
        Note((int)item.inputSourceMode);
        Note(item.ReadIsPerformed());
        Note(item.ReadWasPerformedThisFrame());
        Note(item.ReadWasCompletedThisFrame());
        Note(item.ReadValue());
        Note(item.TryReadValue(out var value));
        Note(value);
    }

    void Start()
    {
        var empty = new XRInputButtonReader();
        var axis = new XRInputValueReader<Vector2>();
        Note(empty.inputActionPerformed == null);
        Note(empty.inputActionValue == null);
        Note(axis.inputAction == null);
        Observe(empty);
        Note(axis.TryReadValue(out var initial));
        Note(initial);
        Check(!empty.ReadIsPerformed(), "No source");
        End();

        var update = InputSystem.settings.updateMode;
        InputSystem.settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        var pad = InputSystem.AddDevice<Gamepad>();
        var launch = new XRInputButtonReader("Launch", null, true, XRInputButtonReader.InputSourceMode.InputAction);
        var aim = new XRInputValueReader<Vector2>("Aim", XRInputValueReader.InputSourceMode.InputAction);
        try
        {
            Note(launch.inputActionPerformed.name == "Launch");
            Note(launch.inputActionValue.name == "Launch Value");
            Note(launch.inputActionPerformed.wantsInitialStateCheck);
            Note((int)launch.inputActionPerformed.type);
            Note((int)launch.inputActionValue.type);
            Note(launch.inputActionValue.expectedControlType == "Axis");
            Note(aim.inputAction.expectedControlType == "Vector2");
            launch.inputActionPerformed.AddBinding("<Gamepad>/buttonSouth");
            launch.inputActionValue.AddBinding("<Gamepad>/rightTrigger");
            aim.inputAction.AddBinding("<Gamepad>/leftStick");
            launch.EnableDirectActionIfModeUsed();
            aim.EnableDirectActionIfModeUsed();
            Note(launch.inputActionPerformed.enabled);
            Note(launch.inputActionValue.enabled);
            Note(aim.inputAction.enabled);
            Check(launch.inputActionPerformed.enabled && aim.inputAction.enabled, "Direct readers enabled");
            End();

            var state = new GamepadState { rightTrigger = .625f, leftStick = Vector2.up };
            InputSystem.QueueStateEvent(pad, state.WithButton(GamepadButton.South));
            InputSystem.Update();
            Observe(launch);
            Note(aim.ReadValue());
            Note(aim.TryReadValue(out var active));
            Note(active);
            Check(launch.ReadIsPerformed() && active.y > .9f, "Read actions together");
            End();

            var proxy = new XRInputButtonReader();
            proxy.bypass = launch;
            Observe(proxy);
            var position = new XRInputValueReader<Vector2>();
            position.bypass = aim;
            Note(position.TryReadValue(out var viaBypass));
            Note(viaBypass);
            proxy.bypass = null;
            Observe(proxy);
            Note(position.bypass == aim);
            Check(!proxy.ReadIsPerformed() && viaBypass.y > .9f, "Bypass and reset");
            End();

            InputSystem.QueueStateEvent(pad, new GamepadState());
            InputSystem.Update();
            Observe(launch);
            Note(aim.TryReadValue(out var released));
            Note(released);
            launch.DisableDirectActionIfModeUsed();
            aim.DisableDirectActionIfModeUsed();
            Observe(launch);
            Note(aim.inputAction.enabled);
            Check(!launch.ReadIsPerformed() && !aim.inputAction.enabled, "Release and disable");
            End();
        }
        finally
        {
            launch.inputActionPerformed.Dispose();
            launch.inputActionValue.Dispose();
            aim.inputAction.Dispose();
            InputSystem.RemoveDevice(pad);
            InputSystem.settings.updateMode = update;
        }

        manual = new XRInputButtonReader { inputSourceMode = XRInputButtonReader.InputSourceMode.ManualValue };
        manual.QueueManualState(true, .75f);
        Observe(manual);
        End();
    }

    void Update()
    {
        if (complete || frames++ == 0) return;
        Observe(manual);
        Note(manual.manualFramePerformed == Time.frameCount);
        Note(manual.manualFrameCompleted == Time.frameCount);
        if (stage == 6)
        {
            Check(manual.ReadIsPerformed() && manual.ReadWasPerformedThisFrame(), "Queued press");
            manual.QueueManualState(false, .125f, false, true);
        }
        else if (stage == 7)
        {
            Check(!manual.ReadIsPerformed() && manual.ReadWasCompletedThisFrame(), "Queued release");
            manual.QueueManualState(false, 0);
        }
        else
        {
            Check(!manual.ReadWasCompletedThisFrame(), "No repeated release");
            complete = true;
        }
        End();
    }
}
