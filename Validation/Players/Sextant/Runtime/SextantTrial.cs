using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-24500)]
public sealed class SextantTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    Accelerometer accel;
    UnityEngine.InputSystem.Gyroscope spin;
    GravitySensor gravity;
    AttitudeSensor attitude;
    LinearAccelerationSensor linear;
    LocationSensor location;
    CompassSensor compass;
    Pen pen;
    bool compensation, oldLegacy;
    float accuracy, distance;

    void Awake()
    {
        compensation = InputSystem.settings.compensateForScreenOrientation;
        accuracy = InputSystem.settings.locationAccuracy;
        distance = InputSystem.settings.locationDistanceThreshold;
        InputSystem.settings.compensateForScreenOrientation = false;
        oldLegacy = Input.compensateSensors;
        accel = InputSystem.AddDevice<Accelerometer>();
        spin = InputSystem.AddDevice<UnityEngine.InputSystem.Gyroscope>();
        gravity = InputSystem.AddDevice<GravitySensor>();
        attitude = InputSystem.AddDevice<AttitudeSensor>();
        linear = InputSystem.AddDevice<LinearAccelerationSensor>();
        location = InputSystem.AddDevice<LocationSensor>();
        compass = InputSystem.AddDevice<CompassSensor>();
        pen = InputSystem.AddDevice<Pen>();
        foreach (var d in new InputDevice[] { accel, spin, gravity, attitude, linear, location, compass, pen })
            InputSystem.EnableDevice(d);
    }

    void Record()
    {
        // Compare in a common device frame. The desktop and the
        // glasses can report different screen orientations.
        var turn = Quaternion.identity;
        if (InputSystem.settings.compensateForScreenOrientation)
        {
            float angle = Screen.orientation == ScreenOrientation.LandscapeLeft ? 90 :
                Screen.orientation == ScreenOrientation.LandscapeRight ? -90 :
                Screen.orientation == ScreenOrientation.PortraitUpsideDown ? 180 : 0;
            turn = Quaternion.Euler(0, 0, angle);
            Check((turn * accel.acceleration.ReadUnprocessedValue() -
                    accel.acceleration.ReadValue()).sqrMagnitude < 1e-8f, "Screen direction");
            Check(Mathf.Abs(Quaternion.Dot(attitude.attitude.ReadValue() * turn,
                    attitude.attitude.ReadUnprocessedValue())) > .99999f, "Screen attitude");
        }
        var undo = Quaternion.Inverse(turn);
        Note(undo * accel.acceleration.ReadValue());
        Note(accel.acceleration.ReadUnprocessedValue());
        Note(undo * spin.angularVelocity.ReadValue());
        Note(undo * gravity.gravity.ReadValue());
        Note(undo * linear.acceleration.ReadValue());
        var natural = attitude.attitude.ReadValue() * turn;
        if (Quaternion.Dot(natural, attitude.attitude.ReadUnprocessedValue()) < 0)
            natural = new Quaternion(-natural.x,-natural.y,-natural.z,-natural.w);
        Note(natural);
        Note(attitude.attitude.ReadUnprocessedValue());
        Note(accel.enabled); Note(spin.enabled);
        Note(Accelerometer.current == accel);
        Note(GravitySensor.current == gravity);
        Note(LocationSensor.current == location);
        Note(CompassSensor.current == compass);
        Note(location.latitude.ReadValue()); Note(location.longitude.ReadValue());
        Note(location.altitude.ReadValue()); Note((float)location.timestamp.ReadValue());
        Note(location.verticalAccuracy.ReadValue()); Note(location.horizontalAccuracy.ReadValue());
        Note((int)location.status); Note(location.isEnabledByUser);
        Note((float)compass.timestamp.ReadValue()); Note(compass.headingAccuracy.ReadValue());
        Note(compass.magneticHeading.ReadValue()); Note(compass.trueHeading.ReadValue());
        Note(compass.rawVector.ReadValue());
        Note(InputSystem.settings.locationAccuracy);
        Note(InputSystem.settings.locationDistanceThreshold);
        Note(InputSystem.settings.compensateForScreenOrientation);
        Note(pen.position.ReadValue()); Note(pen.tilt.ReadValue()); Note(pen.pressure.ReadValue());
        Note(pen.twist.ReadValue()); Note(pen.tip.isPressed); Note(pen.eraser.isPressed);
        if (stage == 0)
        {
            // No provider is requested. Compare the legacy managed getters
            // before sending reports through the newer Input System.
            Note(Input.gyro == Input.gyro);
            Note(Input.compass == Input.compass);
            Note(Input.location == Input.location);
            Note((int)Input.location.status);
            Note(Input.compass.enabled);
            Note(Input.gyro.enabled);
            Note(Input.accelerationEvents.Length == Input.accelerationEventCount);
            Note(Input.acceleration);
            Note(Input.penEventCount == 0);
            Note((int)Input.GetLastPenContactEvent().contactType);
            Input.ResetPenEvents();
            Input.ClearLastPenContactEvent();
        }
    }

    void Queue(int n)
    {
        float a = n * .125f;
        var point = new Vector3(a, 2 * a, -a);
        InputSystem.QueueDeltaStateEvent(accel.acceleration, point);
        InputSystem.QueueDeltaStateEvent(spin.angularVelocity, -point);
        InputSystem.QueueDeltaStateEvent(gravity.gravity, Vector3.down);
        InputSystem.QueueDeltaStateEvent(linear.acceleration, point + Vector3.up);
        InputSystem.QueueDeltaStateEvent(attitude.attitude, new Quaternion(0, .6f, 0, .8f));
        InputSystem.QueueDeltaStateEvent(location.latitude, a);
        InputSystem.QueueDeltaStateEvent(location.longitude, -a);
        InputSystem.QueueDeltaStateEvent(location.altitude, n + .5f);
        InputSystem.QueueDeltaStateEvent(location.timestamp, 128.375 + n);
        InputSystem.QueueDeltaStateEvent(location.horizontalAccuracy, 17f);
        InputSystem.QueueDeltaStateEvent(location.verticalAccuracy, 7f);
        InputSystem.QueueDeltaStateEvent(compass.timestamp, 128.125 + n);
        InputSystem.QueueDeltaStateEvent(compass.trueHeading, n * 11.25f);
        InputSystem.QueueDeltaStateEvent(compass.headingAccuracy, 6f);
        InputSystem.QueueDeltaStateEvent(compass.magneticHeading, n * 10f);
        InputSystem.QueueDeltaStateEvent(compass.rawVector, point);
        var data = new PenState {
            position = new Vector2(30 + n, 80 - n), pressure = a, tilt = new Vector2(a, -a), twist = .25f,
            buttons = (ushort)(n % 3)
        };
        InputSystem.QueueStateEvent(pen, data);
    }

    void Update()
    {
        if (complete) return;
        Record();
        if (stage == 1) {
            Check(accel.acceleration.ReadValue().x == .125f, "First queued motion");
            Check(location.timestamp.ReadValue() == 129.375, "Double timestamp");
            Check(pen.tip.isPressed, "Pen down");
            InputSystem.settings.locationAccuracy = 17.5f;
            InputSystem.settings.locationDistanceThreshold = -20f;
            location.ResetConfiguration();
        }
        if (stage == 2) {
            Check(InputSystem.settings.locationDistanceThreshold == 0, "Negative distance");
            location.Configure(4f, 10f);
            InputSystem.DisableDevice(spin);
        }
        if (stage == 3) {
            Check(!spin.enabled && spin.angularVelocity.ReadValue() == new Vector3(-.25f, -.5f, .25f), "Soft reset retains noisy gyro");
            InputSystem.EnableDevice(spin);
            InputSystem.settings.locationAccuracy = float.NaN;
            InputSystem.settings.compensateForScreenOrientation = true;
        }
        if (stage == 4) {
            Check(InputSystem.settings.locationAccuracy == 0, "Invalid accuracy");
            Check(spin.enabled, "Sensor reenabled");
            InputSystem.settings.compensateForScreenOrientation = false;
            InputSystem.ResetDevice(accel);
            InputSystem.ResetDevice(location);
        }
        if (stage == 5) {
            Check(accel.acceleration.ReadValue() == new Vector3(.5f, 1, -.5f), "Soft reset retains noisy motion");
            Check(location.timestamp.ReadValue() == 0 && location.latitude.ReadValue() == .5f, "Soft reset clears timestamp only");
            InputSystem.ResetDevice(accel,true);
            InputSystem.ResetDevice(location,true);
        }
        if (stage == 6) {
            Check(accel.acceleration.ReadValue() == Vector3.zero && location.latitude.ReadValue() == 0, "Hard reset clears noisy motion");
            InputSystem.settings.locationAccuracy = accuracy;
            InputSystem.settings.locationDistanceThreshold = distance;
            InputSystem.settings.compensateForScreenOrientation = compensation;
            Input.compensateSensors = oldLegacy;
            foreach (var d in new InputDevice[] { accel, spin, gravity, attitude, linear, location, compass, pen })
                InputSystem.RemoveDevice(d);
            complete = true;
        }
        else if (stage < 4) Queue(stage + 1);
        End();
    }
}
