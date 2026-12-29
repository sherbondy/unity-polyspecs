using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Layouts;
using Message = UnityEngine.InputSystem.InputRemoting.Message;
using Kind = UnityEngine.InputSystem.InputRemoting.MessageType;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-24001)]
public sealed class LongbowTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    // Only copy messages for the synthetic controller. Playback consumes a
    // fresh copy since a receiver rewrites the device IDs in its event buffer.
    sealed class Mailbox : IObserver<Message>
    {
        public int watch, source;
        public Message device, state, reset, usage, remove, layout;
        public int delivered;
        public void OnNext(Message m)
        {
            if (watch == 0) return;
            if (m.type == Kind.NewLayout && watch == 1) layout = m;
            else if (m.type == Kind.NewDevice && watch == 2) device = m;
            else if (m.type == Kind.ChangeUsages && watch == 3) usage = m;
            else if (m.type == Kind.RemoveDevice && watch == 4) remove = m;
            else if (m.type == Kind.NewEvents && m.data.Length >= 20 && BitConverter.ToUInt16(m.data, 6) == source)
            {
                if (watch == 5 && m.data.Length > 24) state = m;
                if (watch == 6 && m.data.Length == 20) reset = m;
            }
            else return;
            delivered++;
        }
        public void OnCompleted() { }
        public void OnError(Exception error) { throw error; }
    }

    readonly Mailbox box = new Mailbox();
    Gamepad local;
    int tick;
    const string axis = "DrawLength";
    InputRemoting link;
    IDisposable subscription;
    const int participant = 529;

    static InputControlLayout Make()
    {
        var b = new InputControlLayout.Builder().WithName(axis).WithType<InputDevice>().WithFormat("BOLT").WithSizeInBytes(4);
        b.AddControl("tension").WithLayout("Axis").WithByteOffset(0).WithFormat("FLT");
        return b.Build();
    }

    void Send(Message message)
    {
        if (message.data == null)
        {
            Check(false, "Missing message");
            return;
        }
        message.participantId = participant;
        message.data = (byte[])message.data.Clone();
        ((IObserver<Message>)link).OnNext(message);
    }

    void Start()
    {
        link = InputSystem.remoting;
        Check(link != null, "Development player required");
        subscription = link.Subscribe(box);
        link.StartSending();
    }

    Gamepad Mirrored()
    {
        foreach (var device in InputSystem.devices)
            if (device.remote && device is Gamepad pad) return pad;
        return null;
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        if (tick == 2)
        {
            box.watch = 1;
            InputSystem.RegisterLayoutBuilder(Make, axis);
            box.watch = 2;
            local = InputSystem.AddDevice<Gamepad>("Transmitter");
            box.source = local.deviceId;
            box.watch = 0;
            Check(box.layout.data != null && box.device.data != null, "Missing registration");
        }
        if (tick == 5)
        {
            box.watch = 5;
            InputSystem.QueueStateEvent(local, new GamepadState { leftTrigger = .875f,
                leftStick = new Vector2(.375f, .875f) }.WithButton(GamepadButton.South));
        }
        if (tick == 8)
        {
            box.watch = 3;
            InputSystem.SetDeviceUsage(local, "RightHand");
            box.watch = 6;
            InputSystem.ResetDevice(local, true);
            box.watch = 4;
            InputSystem.RemoveDevice(local);
            box.watch = 0;
            InputSystem.RemoveLayout(axis);
            link.StopSending();
            Check(box.usage.data != null && box.state.data != null && box.reset.data != null && box.remove.data != null,
                "Missing device messages");
        }
        if (tick == 11)
        {
            Send(box.layout);
            Send(box.device);
            Send(box.usage);
            var p = Mirrored();
            Check(p != null && p.deviceId != box.source && p.usages.Count == 1, "Local identity and device role");
            var spec = InputSystem.LoadLayout(axis);
            Check(spec != null && spec.controls.Count > 0, "Generated layout missing");
        }
        if (tick == 14) Send(box.state);
        if (tick == 17) Send(box.reset);
        if (tick == 20) Send(box.remove);
        if (tick == 22)
        {
            link.RemoveRemoteDevices(participant);
            subscription.Dispose();
            link.StartSending();
            int before = box.delivered;
            box.watch = 2;
            var extra = InputSystem.AddDevice<Gamepad>("Unobserved");
            Check(before == box.delivered, "Disposed listener invoked");
            box.watch = 0;
            InputSystem.RemoveDevice(extra);
            link.StopSending();
            InputSystem.RemoveLayout(axis);
        }
        var remote = Mirrored();
        var input = remote ?? (local != null && local.added ? local : null);
        Note(link.sending);
        Note(box.layout.data != null);
        Note(box.device.data != null);
        Note(box.state.data != null);
        Note(box.reset.data != null);
        Note(box.usage.data != null);
        Note(box.remove.data != null);
        Note(input != null); Note(remote != null);
        Note(input != null ? input.usages.Count : -1);
        Note(input?.leftTrigger.ReadValue() ?? -1f);
        Note(input?.buttonSouth.isPressed ?? false);
        Note(input?.leftStick.ReadValue() ?? Vector2.zero);
        if (tick == 16) Check(remote != null && remote.buttonSouth.isPressed && remote.leftTrigger.ReadValue() > .85f,
            "Remote state payload");
        if (tick == 19) Check(remote != null && !remote.buttonSouth.isPressed && remote.leftTrigger.ReadValue() == 0,
            "Remote reset payload");
        if (tick == 21) Check(remote == null, "Removed controller");
        if (tick % 3 == 0) End();
        if (tick == 24) complete = true;
    }
}
