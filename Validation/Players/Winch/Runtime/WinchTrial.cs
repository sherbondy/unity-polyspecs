using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class WinchTrial : MonoBehaviour
{
    public Rigidbody mount, arm;
    public FixedJoint pin;
    SimulationMode original;
    PhysicsScene scene;
    int tick;
    const int steps = 30;
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[8192];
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
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Start()
    {
        original = Physics.simulationMode;
        Physics.simulationMode = SimulationMode.Script;
        scene = Physics.defaultPhysicsScene;
        Check(scene.IsValid() && !scene.IsEmpty(),"Playfield");
        Check(pin.connectedBody == mount && pin.GetComponent<Rigidbody>() == arm,"Chassis");
        arm.sleepThreshold = 0;
        arm.maxAngularVelocity = 12;
        Physics.SyncTransforms();
    }

    void Pose(float yaw)
    {
        arm.gameObject.SetActive(false);
        arm.transform.rotation = Quaternion.Euler(0,yaw,0);
        arm.gameObject.SetActive(true);
        arm.angularVelocity = Vector3.zero;
        arm.linearVelocity = Vector3.zero;
    }

    void Change()
    {
        switch (stage) {
            case 1:
                pin.autoConfigureConnectedOrientation = false;
                pin.connectedOrientation = Quaternion.Euler(0,-15,0);
                break;
            case 2:
                Pose(80);
                break;
            case 3:
                mount.rotation = Quaternion.Euler(0,60,0);
                break;
            case 4:
                pin.autoConfigureConnectedAnchor = false;
                pin.connectedAnchor = new Vector3(.3f,0,.2f);
                break;
            case 5:
                pin.autoConfigureConnectedAnchor = true;
                pin.autoConfigureConnectedOrientation = true;
                Pose(55);
                break;
            case 6:
                pin.connectedBody = null;
                break;
            case 7:
                pin.autoConfigureConnectedOrientation = false;
                pin.connectedOrientation = Quaternion.Euler(0,-30,0);
                break;
            case 8:
                pin.connectedBody = mount;
                pin.massScale = 1.25f;
                pin.connectedMassScale = .5f;
                pin.enableCollision = true;
                pin.enablePreprocessing = false;
                break;
            case 9:
                mount.MoveRotation(Quaternion.Euler(0,35,0));
                break;
        }
        Physics.SyncTransforms();
        arm.WakeUp();
        Note(pin.connectedBody == mount);
        Note(pin.autoConfigureConnectedAnchor);
        Note(pin.autoConfigureConnectedOrientation);
        Note(pin.massScale); Note(pin.connectedMassScale);
        Note(pin.enableCollision); Note(pin.enablePreprocessing);
        Note(pin.anchor); Note(pin.connectedAnchor);
        Note(pin.axis);
        Note(pin.connectedOrientation * Vector3.forward);
        Note(pin.connectedOrientation * Vector3.up);
    }

    void Snapshot()
    {
        var tip = arm.rotation * Vector3.forward;
        Check(Mathf.Abs(tip.sqrMagnitude-1)<.001f,"Corrupted joint frame");
        Note(arm.position);
        Note(tip); Note(arm.rotation * Vector3.up);
        Note(arm.angularVelocity); Note(arm.linearVelocity);
        Note(mount.rotation * Vector3.forward);
        Note(pin.connectedOrientation * Vector3.forward);
        Note(pin.connectedAnchor);
    }

    void Update()
    {
        if (complete) return;
        if (tick == 0) {
            Change();
            Snapshot();
        }
        for (int i=0;i<5;i++) {
            scene.Simulate(.02f);
            tick++;
            if (tick <= 5 || tick % 5 == 0) Snapshot();
        }
        if (tick != steps) return;
        tick = 0;
        End();
        if (stage == sections.Length) {
            Physics.simulationMode = original;
            complete = true;
        }
    }
}
