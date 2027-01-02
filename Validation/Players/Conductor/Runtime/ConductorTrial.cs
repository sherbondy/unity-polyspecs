using UnityEngine;
using System.Runtime.InteropServices;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ConductorTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    Keyboard keys;
    UnityEngine.InputSystem.Gyroscope gyro;
    int ime, layouts;
    float hz;
    Vector2 cursor;
    unsafe long? Provider(InputDevice source, InputDeviceCommand* packet)
    {
        if (source == keys)
        {
            if (packet->type == QueryKeyboardLayoutCommand.Type)
            {
                layouts++;
                ((QueryKeyboardLayoutCommand*)packet)->WriteLayoutName("Deutsch-É-中");
                Note(packet->sizeInBytes);
                return 1;
            }
            if (packet->type == EnableIMECompositionCommand.Type)
            {
                ime += ((EnableIMECompositionCommand*)packet)->imeEnabled ? 1 : -1;
                Note(packet->sizeInBytes);
                Note(*(byte*)packet->payloadPtr);
                return 0;
            }
            if (packet->type == SetIMECursorPositionCommand.Type)
            {
                cursor = ((SetIMECursorPositionCommand*)packet)->position;
                Note(cursor);
                return 0;
            }
        }
        if (source == gyro)
        {
            if (packet->type == SetSamplingFrequencyCommand.Type)
            {
                hz = ((SetSamplingFrequencyCommand*)packet)->frequency;
                Note(hz);
                return 0;
            }
            if (packet->type == new FourCC('S','M','P','L'))
            {
                *(float*)packet->payloadPtr = hz;
                Note(packet->sizeInBytes);
                return 0;
            }
        }
        return null;
    }

    unsafe void Start()
    {
        keys = InputSystem.AddDevice<Keyboard>();
        gyro = InputSystem.AddDevice<UnityEngine.InputSystem.Gyroscope>();
        InputSystem.onDeviceCommand += Provider;
        try
        {
            var layout = QueryKeyboardLayoutCommand.Create();
            Note(keys.ExecuteCommand(ref layout) == 1);
            Note(layout.ReadLayoutName() == "Deutsch-É-中");
            Note(layouts);
            Check(layout.ReadLayoutName() == "Deutsch-É-中", "inline keyboard buffer");
            End();

            keys.SetIMEEnabled(true);
            keys.SetIMECursorPosition(new Vector2(26.5f, 4.75f));
            Note(ime);
            Check(ime == 1 && cursor.x == 26.5f, "IME on");
            keys.SetIMEEnabled(false);
            Note(ime);
            End();

            var enable = EnableIMECompositionCommand.Create(true);
            var position = SetIMECursorPositionCommand.Create(new Vector2(1.25f, -23.5f));
            Note(keys.ExecuteCommand(ref enable) == 0);
            Note(keys.ExecuteCommand(ref position) == 0);
            Check(ime == 1 && cursor.y == -23.5f, "commands");
            End();

            gyro.samplingFrequency = 89.125f;
            Note(gyro.samplingFrequency);
            Check(gyro.samplingFrequency == 89.125f, "sensor rate");
            var sample = SetSamplingFrequencyCommand.Create(20f);
            Note(gyro.ExecuteCommand(ref sample) == 0);
            Note(gyro.samplingFrequency);
            Check(gyro.samplingFrequency == 20f, "sensor command");
            End();
        }
        finally
        {
            InputSystem.onDeviceCommand -= Provider;
            InputSystem.RemoveDevice(keys);
            InputSystem.RemoveDevice(gyro);
        }
        complete = true;
    }
}
