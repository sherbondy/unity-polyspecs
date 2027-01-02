using UnityEngine;
using System.Runtime.InteropServices;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;

public class InstrumentPad : Gamepad
{
    public int dispatched;
    public int signals;

    protected override unsafe long ExecuteCommand(InputDeviceCommand* command)
    {
        if (command->type == default(DynamoTrial.Signal).typeStatic)
        {
            signals++;
            var signal = (DynamoTrial.Signal*)command;
            signal->channel *= 2;
            return 0x1166AABB00771234L;
        }
        if (command->type == new FourCC('X', 'P', 'R', 'B'))
            dispatched++;
        return base.ExecuteCommand(command);
    }
}

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DynamoTrial : MonoBehaviour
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

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    public struct Signal : IInputDeviceCommandInfo
    {
        [FieldOffset(0)] public InputDeviceCommand header;
        [FieldOffset(8)] public ushort phase;
        [FieldOffset(12)] public int channel;
        [FieldOffset(16)] public Vector2 response;
        public FourCC typeStatic => new FourCC('D', 'Y', 'N', 'O');
        public static Signal Make(ushort phase) => new Signal
        {
            header = new InputDeviceCommand(new FourCC('D', 'Y', 'N', 'O'), 24),
            phase = phase, channel = -140001, response = new Vector2(32.75f, -7.5f)
        };
    }

    Gamepad a, b;
    InstrumentPad instrument;
    int forwarded;
    int first, second, tails, motors;
    Vector2 latestA, latestB;

    bool Owns(InputDevice device) => device == a || device == b;

    unsafe long? Observe(InputDevice device, InputDeviceCommand* command)
    {
        if (device == instrument && instrument != null)
        {
            if (command->type == new FourCC('X', 'P', 'R', 'B')) forwarded++;
            if (command->type == default(Signal).typeStatic)
            {
                var s = (Signal*)command;
                if (s->phase == 8) return 15;
                s->channel += 1;
            }
        }
        if (!Owns(device)) return null;
        if (command->type == default(Signal).typeStatic)
        {
            var signal = (Signal*)command;
            first++;
            Note(first);
            Note(device == b);
            Note(command->sizeInBytes);
            Note(command->payloadSizeInBytes);
            Note(signal->phase);
            Note(signal->channel);
            Note(signal->response);
            var position = (int*)command->payloadPtr;
            position[1] += 11;
            signal->response.y = 5.25f;
            return null;
        }
        if (command->type == new FourCC('R', 'M', 'B', 'L'))
        {
            var pair = (float*)command->payloadPtr;
            var speed = new Vector2(pair[0], pair[1]);
            if (device == a) latestA = speed;
            else latestB = speed;
            Note(command->sizeInBytes);
            Note(device == a);
            Note(speed);
            motors++;
            return InputDeviceCommand.GenericSuccess;
        }
        if (command->type == QueryDimensionsCommand.Type)
        {
            ((QueryDimensionsCommand*)command)->outDimensions = new Vector2(44, 71);
            return 8;
        }
        if (command->type == QueryEnabledStateCommand.Type)
        {
            ((QueryEnabledStateCommand*)command)->isEnabled = true;
            return InputDeviceCommand.GenericSuccess;
        }
        if (command->type == SetSamplingFrequencyCommand.Type)
        {
            var data = (SetSamplingFrequencyCommand*)command;
            Note(data->frequency);
            data->frequency *= 2;
            return 4;
        }
        return null;
    }

    unsafe long? Respond(InputDevice device, InputDeviceCommand* command)
    {
        if (!Owns(device) || command->type != default(Signal).typeStatic) return null;
        second++;
        var signal = (Signal*)command;
        Note(signal->channel);
        Note(signal->response);
        signal->response.x += signal->phase;
        if (signal->phase == 0) return 0;
        if (signal->phase == 1) return 0x12345678ABCDEF01L;
        return null;
    }

    unsafe long? Last(InputDevice device, InputDeviceCommand* command)
    {
        if (!Owns(device) || command->type != default(Signal).typeStatic) return null;
        tails++;
        return -25;
    }

    void Roundtrip(Gamepad pad, ushort phase, long expected)
    {
        var signal = Signal.Make(phase);
        long reply = pad.ExecuteCommand(ref signal);
        Note(reply == expected);
        Note(signal.channel);
        Note(signal.response);
        Note(tails);
        Check(reply == expected && signal.channel == -139990 &&
            signal.response == new Vector2(32.75f + phase, 5.25f), "by-reference command");
    }

    unsafe void Start()
    {
        a = InputSystem.AddDevice<Gamepad>();
        b = InputSystem.AddDevice<Gamepad>();
        InputSystem.onDeviceCommand += Observe;
        InputSystem.onDeviceCommand += Respond;
        InputSystem.onDeviceCommand += Last;
        try
        {
            Roundtrip(a, 0, 0);
            Roundtrip(b, 1, 0x12345678ABCDEF01L);
            Roundtrip(a, 3, -25);
            Check(first == 3 && second == 3 && tails == 1, "ordered handlers");
            End();

            var dimensions = QueryDimensionsCommand.Create();
            Note(a.ExecuteCommand(ref dimensions) == 8);
            Note(dimensions.outDimensions);
            var enabled = QueryEnabledStateCommand.Create();
            Note(b.ExecuteCommand(ref enabled) == 1);
            Note(enabled.isEnabled);
            var frequency = SetSamplingFrequencyCommand.Create(59.75f);
            Note(a.ExecuteCommand(ref frequency) == 4);
            Note(frequency.frequency);
            Check(dimensions.outDimensions == new Vector2(44, 71) && enabled.isEnabled &&
                frequency.frequency == 119.5f, "device queries");
            End();

            a.SetMotorSpeeds(-1, 1.5f);
            b.SetMotorSpeeds(.25f, .875f);
            Check(motors == 2 && latestA == new Vector2(0, 1), "motor clamp");
            a.PauseHaptics();
            Check(latestA == Vector2.zero && latestB == new Vector2(.25f, .875f), "pause one pad");
            a.ResumeHaptics();
            Check(latestA.y == 1, "resume");
            End();

            InputSystem.PauseHaptics();
            Check(latestA == Vector2.zero && latestB == Vector2.zero, "pause all");
            InputSystem.ResumeHaptics();
            Check(latestA.y == 1 && latestB.x == .25f, "resume all");
            InputSystem.ResetHaptics();
            InputSystem.ResumeHaptics();
            Note(motors);
            Check(motors == 10 && latestA == Vector2.zero && latestB == Vector2.zero, "reset");
            End();

            var unknown = new InputDeviceCommand(new FourCC('X', 'P', 'R', 'B'));
            Note(unknown.payloadSizeInBytes);
            Note(a.ExecuteCommand(ref unknown) == InputDeviceCommand.GenericFailure);
            Note(first); Note(second); Note(tails);
            InputSystem.RegisterLayout<InstrumentPad>();
            instrument = InputSystem.AddDevice<InstrumentPad>();
            InputDevice routed = instrument;
            var raw = Signal.Make(7);
            var code = routed.ExecuteCommand(ref raw);
            Note(code == 0x1166AABB00771234L);
            Note(raw.channel);
            Check(raw.channel == -280000 && code == 0x1166AABB00771234L, "observer then override");
            raw = Signal.Make(8);
            Check(instrument.ExecuteCommand(ref raw) == 15 && instrument.signals == 1, "intercept");
            Note(raw.channel); Note(instrument.signals);
            Note(routed.ExecuteCommand(ref unknown) == InputDeviceCommand.GenericFailure);
            Note(forwarded); Note(instrument.dispatched);
            Check(forwarded == 1 && instrument.dispatched == 1, "base forwards once");
            End();
        }
        finally
        {
            InputSystem.onDeviceCommand -= Last;
            InputSystem.onDeviceCommand -= Respond;
            InputSystem.onDeviceCommand -= Observe;
            if (instrument != null) InputSystem.RemoveDevice(instrument);
            InputSystem.RemoveDevice(a);
            InputSystem.RemoveDevice(b);
        }
        complete = true;
    }
}
