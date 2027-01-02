using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class VernierTrial : MonoBehaviour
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

    static InputStateBlock Block(FourCC format, uint first, uint bit, uint width)
    {
        return new InputStateBlock { format = format, byteOffset = first, bitOffset = bit, sizeInBits = width };
    }

    unsafe void Start()
    {
        var types = new[] { typeof(int), typeof(uint), typeof(byte), typeof(sbyte), typeof(short),
            typeof(ushort), typeof(float), typeof(double), typeof(Vector2), typeof(Vector3),
            typeof(Quaternion), typeof(long), typeof(ulong), typeof(string) };
        foreach (var t in types)
        {
            var code = InputStateBlock.GetPrimitiveFormatFromType(t);
            Note(InputStateBlock.GetSizeOfPrimitiveFormatInBits(code));
        }
        Check(InputStateBlock.GetPrimitiveFormatFromType(typeof(short)) == InputStateBlock.FormatShort, "short format");
        Check(InputStateBlock.GetSizeOfPrimitiveFormatInBits(InputStateBlock.FormatVector2) == 64, "stick width");
        End();

        byte* storage = stackalloc byte[48];
        byte* mirror = stackalloc byte[48];
        for (int i = 0; i < 48; i++) { storage[i] = 0; mirror[i] = 0x5C; }
        var flag = Block(InputStateBlock.FormatBit, 0, 7, 1);
        var channel = Block(InputStateBlock.FormatBit, 0, 2, 4);
        var signed = Block(InputStateBlock.FormatSBit, 4, 3, 5);
        flag.WriteInt(storage, 1);
        for (int n = 0; n < 16; ++n)
        {
            channel.WriteInt(storage, n);
            signed.WriteInt(storage, n - 7);
            Note(storage[0]); Note(storage[4]);
            Note(channel.ReadInt(storage)); Note(channel.ReadFloat(storage)); Note((float)signed.ReadDouble(storage));
            Check(channel.ReadInt(storage) == n && flag.ReadInt(storage) == 1, "adjacent bits");
            Check(signed.ReadInt(storage) == n - 7, "signed offset");
        }
        End();

        var a = Block(InputStateBlock.FormatShort, 8, 0, 16);
        var b = Block(InputStateBlock.FormatByte, 10, 0, 8);
        var c = Block(InputStateBlock.FormatFloat, 12, 0, 32);
        var d = Block(InputStateBlock.FormatDouble, 16, 0, 64);
        foreach (float sample in new[] { -1f, -.75f, -.125f, 0f, .125f, .5f, 1f })
        {
            a.WriteFloat(storage, sample);
            b.WriteDouble(storage, (sample + 1) * .5);
            c.WriteFloat(storage, sample * 3);
            d.WriteDouble(storage, sample * 7);
            Note(a.ReadInt(storage)); Note(a.ReadFloat(storage));
            Note(b.ReadInt(storage)); Note((float)b.ReadDouble(storage));
            Note(c.ReadFloat(storage)); Note((float)d.ReadDouble(storage));
            Check(c.ReadFloat(storage) == sample * 3 && d.ReadDouble(storage) == sample * 7, "floating point");
        }
        End();

        var codeword = Block(InputStateBlock.FormatInt, 24, 0, 32);
        codeword.Write(storage, PrimitiveValue.From(-18725));
        codeword.CopyToFrom(mirror, storage);
        Note(codeword.ReadInt(mirror));
        Note(mirror[23]); Note(mirror[28]);
        Check(mirror[23] == 92 && mirror[28] == 92 && codeword.ReadInt(mirror) == -18725, "unaltered padding");
        End();

        var first = InputSystem.AddDevice<Gamepad>();
        var next = InputSystem.AddDevice<Gamepad>();
        try
        {
            Note(next.stateBlock.byteOffset > first.stateBlock.byteOffset);
            Note(next.stateBlock.byteOffset - first.stateBlock.byteOffset);
            foreach (var pad in new[]{first, next})
            {
                var layout = pad.stateBlock;
                var stick = pad.leftStick.x.stateBlock;
                var trigger = pad.rightTrigger.stateBlock;
                Note(layout.sizeInBits); Note(stick.byteOffset - layout.byteOffset);
                Note(stick.bitOffset); Note(stick.sizeInBits); Note(stick.format == InputStateBlock.FormatFloat);
                Note(trigger.byteOffset - layout.byteOffset); Note(trigger.sizeInBits);
                using (StateEvent.From(pad, out var packet))
                {
                    var addr = pad.leftStick.x.GetStatePtrFromStateEvent(packet);
                    stick.WriteFloat(addr, -.625f);
                    trigger.WriteFloat(addr, .875f);
                    Note(pad.leftStick.x.ReadValueFromEvent(packet));
                    Note(pad.rightTrigger.ReadValueFromEvent(packet));
                    Check(stick.ReadFloat(addr) == -.625f && pad.rightTrigger.ReadValueFromEvent(packet) == .875f,
                        "state block and event point to the same input");
                }
            }
        }
        finally
        {
            InputSystem.RemoveDevice(next);
            InputSystem.RemoveDevice(first);
        }
        End();
        complete = true;
    }
}
