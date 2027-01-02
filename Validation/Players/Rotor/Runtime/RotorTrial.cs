using UnityEngine;
using System.Runtime.InteropServices;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.Layouts;

[StructLayout(LayoutKind.Sequential)]
public struct TwoChannels : IInputStateTypeInfo
{
    public FourCC format => new FourCC('R', 'O', 'T', 'R');
    [InputControl(layout = "Axis")] public float speed;
    [InputControl(layout = "Axis")] public float limit;
}

[StructLayout(LayoutKind.Sequential)]
public struct LimitOnly : IInputStateTypeInfo
{
    public FourCC format => new FourCC('L', 'I', 'M', 'T');
    public float limit;
}

[InputControlLayout(stateType = typeof(TwoChannels))]
public class RotorBoard : InputDevice, IInputUpdateCallbackReceiver, IInputStateCallbackReceiver
{
    public AxisControl speed { get; private set; }
    public AxisControl limit { get; private set; }
    public int events, next, updates, offsets, order;
    public bool ignore;

    protected override void FinishSetup()
    {
        base.FinishSetup();
        speed = GetChildControl<AxisControl>("speed");
        limit = GetChildControl<AxisControl>("limit");
    }

    void IInputUpdateCallbackReceiver.OnUpdate()
    {
        updates++;
        order = order * 10 + 3;
    }

    void IInputStateCallbackReceiver.OnNextUpdate()
    {
        next++;
        order = order * 10 + 1;
    }

    bool IInputStateCallbackReceiver.GetStateOffsetForEvent(InputControl control, InputEventPtr input, ref uint offset)
    {
        offsets++;
        if (control != null && control != limit) return false;
        offset = 4;
        return true;
    }

    void IInputStateCallbackReceiver.OnStateEvent(InputEventPtr input)
    {
        events++;
        if (ignore) return;
        if (speed.ReadValueFromEvent(input, out float value))
            InputState.Change(this, input);
        else if (limit.ReadValueFromEvent(input, out float one))
            InputState.Change(limit, one, default, input);
    }
}

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RotorTrial : MonoBehaviour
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

    RotorBoard board;
    void Before()
    {
        if (board != null) board.order = board.order * 10 + 2;
    }
    void After()
    {
        if (board != null) board.order = board.order * 10 + 4;
    }
    void Snapshot(float expectedSpeed, float expectedLimit)
    {
        board.order = 0;
        InputSystem.Update();
        Note(board.order);
        Note(board.updates);
        Note(board.next);
        Note(board.events);
        Note(board.offsets);
        Note(board.speed.ReadValue());
        Note(board.limit.ReadValue());
        Check(board.speed.ReadValue() == expectedSpeed && board.limit.ReadValue() == expectedLimit,
            "state receiver owns the output");
        Check(board.order == 1234,"manual update order");
        End();
    }

    void Start()
    {
        var mode = InputSystem.settings.updateMode;
        InputSystem.settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        InputSystem.RegisterLayout<RotorBoard>();
        InputSystem.onBeforeUpdate += Before;
        board = InputSystem.AddDevice<RotorBoard>();
        InputSystem.onBeforeUpdate += After;
        try
        {
            InputSystem.QueueStateEvent(board, new TwoChannels { speed = .625f, limit = .875f });
            Snapshot(.625f,.875f);
            board.ignore = true;
            InputSystem.QueueStateEvent(board, new TwoChannels { speed = -.5f, limit = .25f });
            Snapshot(.625f,.875f);
            board.ignore = false;
            InputSystem.QueueStateEvent(board, new LimitOnly { limit = .375f });
            Snapshot(.625f,.375f);
            InputSystem.QueueStateEvent(board, new TwoChannels { speed = .25f, limit = .5f });
            Snapshot(.25f,.5f);
            Check(board.events == 4 && board.offsets > 0, "mapped packet");
            InputSystem.RemoveDevice(board);
            board.order = 0;
            InputSystem.Update();
            Note(board.order); Note(board.next); Note(board.updates); Note(board.events);
            Check(board.order == 24 && board.next == 4 && board.updates == 4, "receiver detached");
            End();
        }
        finally
        {
            InputSystem.onBeforeUpdate -= After;
            InputSystem.onBeforeUpdate -= Before;
            if (board != null && board.added) InputSystem.RemoveDevice(board);
            InputSystem.RemoveLayout("RotorBoard");
            InputSystem.settings.updateMode = mode;
        }
        complete = true;
    }
}
