using UnityEngine;
using System.Runtime.InteropServices;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TransducerTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    int queries, syncs, enables, disables, resets;
    long syncReply;
    string nameFilter = "TestPad";
    unsafe long? Backend(InputDevice sender, InputDeviceCommand* command)
    {
        if (sender.name != nameFilter) return null;
        if (command->type == QueryEnabledStateCommand.Type)
        {
            queries++;
            Note(1); Note(command->sizeInBytes);
            ((QueryEnabledStateCommand*)command)->isEnabled = true;
            return 1;
        }
        if (command->type == RequestSyncCommand.Type)
        {
            syncs++;
            Note(2); Note(command->sizeInBytes);
            return syncReply;
        }
        if (command->type == DisableDeviceCommand.Type)
        {
            disables++;
            Note(3); Note(command->sizeInBytes);
            return 1;
        }
        if (command->type == EnableDeviceCommand.Type)
        {
            enables++;
            Note(4); Note(command->sizeInBytes);
            return 1;
        }
        if (command->type == RequestResetCommand.Type)
        {
            resets++;
            Note(5); Note(command->sizeInBytes);
            return 1;
        }
        return null;
    }

    void Totals(Gamepad device)
    {
        Note(device.enabled);
        Note(queries); Note(syncs);
        Note(enables); Note(disables); Note(resets);
        End();
    }

    unsafe void Start()
    {
        InputSystem.onDeviceCommand += Backend;
        var device = InputSystem.AddDevice<Gamepad>(nameFilter);
        try
        {
            Note(device.name == nameFilter);
            Note(device.added);
            Note(InputSystem.TrySyncDevice(device));
            Check(queries > 0 && syncs > 0, "discovery");
            Totals(device);

            InputSystem.DisableDevice(device, true);
            Note(device.enabled);
            InputSystem.DisableDevice(device, true);
            InputSystem.EnableDevice(device);
            Check(device.enabled && disables == 0, "frontend only");
            Totals(device);

            InputSystem.DisableDevice(device);
            Note(device.enabled);
            InputSystem.EnableDevice(device);
            Check(enables == 1 && disables == 1, "full restart");
            Totals(device);

            syncReply = InputDeviceCommand.GenericFailure;
            InputSystem.DisableDevice(device);
            InputSystem.EnableDevice(device);
            Check(!InputSystem.TrySyncDevice(device), "declined sync");
            Totals(device);

            var previous = resets;
            InputSystem.ResetDevice(device, true);
            Check(resets == previous + 1, "hard reset");
            Totals(device);
        }
        finally
        {
            InputSystem.onDeviceCommand -= Backend;
            InputSystem.RemoveDevice(device);
        }

        bool nullDevice = false, missing = false;
        try { InputSystem.TrySyncDevice(null); }
        catch (System.ArgumentNullException) { nullDevice = true; }
        try { InputSystem.TrySyncDevice(device); }
        catch (System.InvalidOperationException) { missing = true; }
        Note(nullDevice); Note(missing);
        Check(nullDevice && missing, "sync validation");
        End();
        complete = true;
    }
}
