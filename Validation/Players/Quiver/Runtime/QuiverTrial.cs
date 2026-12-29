using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Message = UnityEngine.InputSystem.InputRemoting.Message;
using Kind = UnityEngine.InputSystem.InputRemoting.MessageType;
using Phase = UnityEngine.InputSystem.TouchPhase;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-29000)]
public sealed class QuiverTrial : MonoBehaviour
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

    public UnityRemoteTestScript controls;
    IObserver<Message> endpoint;
    int tick;
    bool touched, moved, rotated;
    Vector3 start;
    Quaternion initial;

    void Announce(int sender, int id, string layout)
    {
        string json = "{\"name\":\"peer" + sender + id + "\",\"layout\":\"" + layout +
            "\",\"deviceId\":" + id + ",\"usages\":[],\"description\":{}}";
        Data(sender, Kind.NewDevice, json);
    }

    void Data(int sender, Kind type, string json) =>
        endpoint.OnNext(new Message { type = type, participantId = sender,
            data = System.Text.Encoding.UTF8.GetBytes(json) });

    T Peer<T>() where T : InputDevice
    {
        foreach (var d in InputSystem.devices)
            if (d.remote && d is T peer) return peer;
        return null;
    }

    bool compensation;
    void Start()
    {
        // Send identical sensor reports in the device frame. The
        // separate orientation trial checks screen compensation.
        compensation = InputSystem.settings.compensateForScreenOrientation;
        InputSystem.settings.compensateForScreenOrientation = false;
        start = controls.rotatingCube.position;
        initial = controls.rotatingCube.rotation;
        endpoint = InputSystem.remoting;
        Check(endpoint != null, "Development player required");
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        if (tick == 6)
        {
            Announce(12, 4, "Touchscreen");
            Announce(12, 5, "Gyroscope");
            Announce(12, 6, "Accelerometer");
        }
        if (tick == 10) Announce(23, 4, "Gamepad");
        if (tick == 14) Data(23, Kind.ChangeUsages, "{\"deviceId\":4,\"usages\":[\"RightHand\"]}");
        if (tick >= 7 && tick <= 21)
        {
            var screen = Peer<Touchscreen>();
            InputSystem.QueueStateEvent(screen, new TouchState { touchId = 4,
                phase = tick == 7 ? Phase.Began : tick == 21 ? Phase.Ended : Phase.Moved,
                position = new Vector2(220 + tick * 8, 320), pressure = .5f });
            InputSystem.QueueDeltaStateEvent(Peer<UnityEngine.InputSystem.Gyroscope>().angularVelocity, new Vector3(1, 2, .5f));
            InputSystem.QueueDeltaStateEvent(Peer<Accelerometer>().acceleration, new Vector3(.25f, -.75f, 0));
        }
        if (tick == 22) endpoint.OnNext(new Message { participantId = 12,
            type = Kind.RemoveDevice, data = BitConverter.GetBytes(5) });
        if (tick == 26) InputSystem.remoting.RemoveRemoteDevices(23);
        if (tick == 29) controls.ResetCube();
        if (tick == 34) endpoint.OnNext(new Message { participantId = 12, type = Kind.Disconnect });
    }

    void LateUpdate()
    {
        if (complete) return;
        int connected = 0;
        foreach (var d in InputSystem.devices)
            if (d.remote) connected++;
        Note(connected);
        var gamepad = Peer<Gamepad>();
        Note(gamepad == null ? -1 : gamepad.usages.Count);
        Note(controls.rotatingCube.position);
        Note(controls.rotatingCube.rotation);
        Note(controls.touchInputText.text.Length);
        Note(controls.gyroInputText.text.Length);
        Note(controls.accelerometerInputText.text.Length);
        touched |= controls.touchInputText.text.Contains("id=4");
        moved |= (controls.rotatingCube.position - start).sqrMagnitude > .001f;
        rotated |= Quaternion.Angle(initial, controls.rotatingCube.rotation) > .5f;
        if (tick == 16) Check(connected == 4 && gamepad.usages.Count == 1, "Remote identity and usages");
        if (tick == 28) Check(connected == 2 && gamepad == null, "Participant cleanup");
        if (tick % 5 == 0) End();
        if (tick == 40)
        {
            Check(touched && moved && rotated, "Missing input motion");
            Check(connected == 0, "Disconnected device remains");
            InputSystem.settings.compensateForScreenOrientation = compensation;
            complete = true;
        }
    }
}
