using UnityEngine;

// Identical geometry and clock for Play Mode, a local native replay and the
// signed Lens. The test consumes public properties, never driver internals.
public sealed class AxleTrial : MonoBehaviour
{
    public Rigidbody chassis;
    public WheelCollider[] tires;
    public Collider road;
    public bool complete;
    [System.NonSerialized] public string failure;
    public int checks, count;
    public float[] samples = new float[960];
    int step;

    // This factory runs in the Unity Editor and the reference test. Export
    // its ordinary scene graph so the receiving side exercises serialization.
    public static AxleTrial Create()
    {
        var root = new GameObject("Axle");
        var trial = root.AddComponent<AxleTrial>();
        var floor = new GameObject("Road");
        floor.transform.SetParent(root.transform);
        floor.transform.position = new Vector3(0, -.5f, 0);
        var surface = floor.AddComponent<BoxCollider>();
        surface.size = new Vector3(400, 1, 400);
        trial.road = surface;
        var frame = new GameObject("Chassis");
        frame.transform.SetParent(root.transform);
        frame.transform.position = new Vector3(0, .55f, 0);
        frame.AddComponent<BoxCollider>().size = new Vector3(1.6f, .3f, 3);
        trial.chassis = frame.AddComponent<Rigidbody>();
        trial.chassis.mass = 1200;
        trial.chassis.sleepThreshold = .005f;
        trial.tires = new WheelCollider[4];
        for (int i = 0; i < 4; i++)
        {
            var node = new GameObject("Hub " + i);
            node.transform.SetParent(frame.transform, false);
            node.transform.localPosition = new Vector3((i & 1) == 0 ? -.8f : .8f, 0, i < 2 ? 1.25f : -1.25f);
            var wheel = node.AddComponent<WheelCollider>();
            trial.tires[i] = wheel;
            wheel.radius = .35f;
            wheel.mass = 20;
            wheel.wheelDampingRate = .25f;
            wheel.suspensionDistance = .3f;
            wheel.suspensionSpring = new JointSpring { spring = 35000, damper = 4500, targetPosition = .5f };
            wheel.forceAppPointDistance = 0;
        }
        return trial;
    }
    void Check(bool valid, string label)
    {
        checks++;
        if (!valid && failure == null) failure = label;
    }
    void Sample(float x) => samples[count++] = x;
    void Vector(Vector3 a) { Sample(a.x); Sample(a.y); Sample(a.z); }
    void Curve(WheelFrictionCurve f)
    {
        Sample(f.extremumSlip); Sample(f.extremumValue);
        Sample(f.asymptoteSlip); Sample(f.asymptoteValue); Sample(f.stiffness);
    }
    void Drive(float drive, float brakes, float steer)
    {
        for (int i = 0; i < 4; i++)
        {
            var wheel = tires[i];
            wheel.motorTorque = drive;
            wheel.brakeTorque = brakes;
            wheel.steerAngle = i < 2 ? steer : 0;
        }
    }
    void Read()
    {
        var wheel = tires[0];
        wheel.GetWorldPose(out var position, out var rotation);
        var grounded = wheel.GetGroundHit(out var hit);
        Check(grounded == wheel.isGrounded, "ground state");
        Check(!grounded || hit.collider == road, "road");
        // A disabled layer pair could make two implementations agree in
        // free fall. Require the scenario itself to complete on the road.
        if (step == 99)
        {
            Check(grounded && hit.force > 1000, "loaded suspension");
            Check(Mathf.Abs(chassis.position.y - .5f) < .1f, "ride height");
        }
        if (step == 160) Check(grounded && chassis.linearVelocity.z > 1 && wheel.rpm > 1, "drive");
        if (step == 240) Check(grounded && Mathf.Abs(chassis.linearVelocity.x) > .1f, "steer");
        if (step == 339) Check(grounded && chassis.linearVelocity.magnitude < .35f, "stop");
        Sample(step); Vector(chassis.position); Vector(chassis.linearVelocity);
        Vector(position); Vector(rotation * Vector3.forward);
        Sample(wheel.rpm); Sample(wheel.rotationSpeed);
        Sample(grounded ? 1 : 0);
        Vector(hit.point); Vector(hit.normal); Vector(hit.forwardDir); Vector(hit.sidewaysDir);
        Sample(hit.force); Sample(hit.forwardSlip); Sample(hit.sidewaysSlip);
    }
    void Start()
    {
        Physics.simulationMode = SimulationMode.Script;
        Physics.gravity = new Vector3(0, -9.81f, 0);
        Physics.SyncTransforms();
        var w = tires[0];
        w.ConfigureVehicleSubsteps(5, 5, 2);
        Curve(w.forwardFriction); Curve(w.sidewaysFriction);
        Vector(w.center); Sample(w.radius); Sample(w.mass); Sample(w.wheelDampingRate);
        Sample(w.suspensionDistance); Sample(w.suspensionSpring.spring);
        Sample(w.suspensionSpring.damper); Sample(w.suspensionSpring.targetPosition);
        Sample(w.forceAppPointDistance); Sample(w.suspensionExpansionLimited ? 1 : 0);
        foreach (var t in tires) Sample(t.sprungMass);
        Drive(0, 0, 0);
    }
    // One substep isolates the tire force from the change in wheel
    // speed it produces. Cover both sides of the peaks, the tail, braking,
    // lateral slip, mixed traction and a second user-defined curve.
    void Grip(int index)
    {
        var i = index % 30;
        if (index == 0) {
            tires[0].ConfigureVehicleSubsteps(5, 1, 1);
            Drive(0, 0, 0);
        }
        if (index == 30)
            foreach (var t in tires) {
                t.forwardFriction = new WheelFrictionCurve {
                    extremumSlip = .25f, extremumValue = 1.2f,
                    asymptoteSlip = .65f, asymptoteValue = .75f, stiffness = .8f
                };
                t.sidewaysFriction = new WheelFrictionCurve {
                    extremumSlip = .3f, extremumValue = .6f,
                    asymptoteSlip = .5f, asymptoteValue = .33f, stiffness = 1.1f
                };
            }
        float side = i < 20 ? 0 : i < 28 ? (i-19)*.085f : -.65f;
        float difference = i < 20 ? i*.05f : i < 28 ? 0 : i==28 ? -.6f : .4f;
        chassis.position = new Vector3(0, .5f, 0);
        chassis.rotation = Quaternion.identity;
        chassis.linearVelocity = new Vector3(side*10, 0, 10);
        chassis.angularVelocity = Vector3.zero;
        foreach (var t in tires) t.rotationSpeed = (1-difference)*10/t.radius*Mathf.Rad2Deg;
        Physics.Simulate(.02f);
        Check(tires[0].GetGroundHit(out var hit) && hit.collider == road, "tire contact");
        Sample(hit.forwardSlip); Sample(hit.sidewaysSlip); Sample(hit.force);
        Sample(chassis.linearVelocity.z); Sample(chassis.linearVelocity.x);
        Sample(tires[0].rpm);
    }
    void Update()
    {
        if (complete) return;
        for (int n = 0; n < 4; n++, step++)
        {
            if (step >= 340) { Grip(step-340); continue; }
            if (step == 100) Drive(400, 0, 0);
            if (step == 200) Drive(120, 0, 10);
            if (step == 240) Drive(0, 1500, 0);
            Physics.Simulate(.02f);
            if (step == 0 || step == 1 || step == 4 || step == 30 || step == 60 ||
                step == 99 || step == 100 || step == 101 || step == 120 || step == 160 ||
                step == 200 || step == 220 || step == 240 || step == 280 || step == 300 || step == 339)
                Read();
        }
        if (step == 400) complete = true;
    }
}
