using System;
using System.Collections.Generic;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WindlassTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[48];
    public float[] samples = new float[6000];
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

    Rigidbody2D drag, rotor;
    HingeJoint2D hinge;
    TargetJoint2D line;
    SimulationMode2D previous;
    const float dt = .02f;
    Rigidbody2D Make(string label, float x)
    {
        var node = new GameObject(label);
        node.transform.position = new Vector3(x, 2, 0);
        var body = node.AddComponent<Rigidbody2D>();
        body.gravityScale = 0;
        var shape = node.AddComponent<CircleCollider2D>();
        shape.radius = .5f;
        body.mass = 2;
        return body;
    }
    void Start()
    {
        previous = Physics2D.simulationMode;
        Physics2D.simulationMode = SimulationMode2D.Script;
        drag = Make("Sled", -4);
        rotor = Make("Pulley", 4);
        hinge = rotor.gameObject.AddComponent<HingeJoint2D>();
        hinge.autoConfigureConnectedAnchor = false;
        hinge.connectedAnchor = rotor.position;
        line = drag.gameObject.AddComponent<TargetJoint2D>();
        line.autoConfigureTarget = false;
        line.anchor = Vector2.zero;
        line.maxForce = 50;
        line.target = drag.position;
    }

    void Record()
    {
        Note(line.anchor); Note(line.target);
        Note(line.autoConfigureTarget);
        Note(line.maxForce); Note(line.frequency); Note(line.dampingRatio);
        Note(hinge.motor.maxMotorTorque); Note(hinge.motor.motorSpeed);
        Note(hinge.useMotor);
        Note(drag.position); Note(drag.linearVelocity);
        Note(drag.rotation); Note(drag.angularVelocity);
        Note(rotor.position); Note(rotor.rotation); Note(rotor.angularVelocity);
        Note(hinge.jointSpeed); Note(hinge.jointAngle);
        Note(hinge.GetMotorTorque(dt)); Note(hinge.GetReactionTorque(dt));
        Note(line.GetReactionForce(dt));
    }

    void Update()
    {
        if (complete) return;
        if (stage == 0 || stage == 16 || stage == 32)
        {
            line.frequency = 2f + stage / 16;
            line.dampingRatio = .5f + stage / 64f;
            line.anchor = new Vector2(0, stage / 128f);
        }
        line.target = new Vector2(-4 + Mathf.Min(20, stage) * .04f, 2 + Mathf.Max(0, stage - 25) * .025f);
        var motor = hinge.motor;
        motor.motorSpeed = stage < 16 ? 90 : stage < 32 ? -75 : 0;
        motor.maxMotorTorque = 2 + stage / 16;
        hinge.motor = motor;
        hinge.useMotor = stage < 45;
        motor.motorSpeed = 999f;
        Check(hinge.motor.motorSpeed != 999f, "Independent motor values");
        Check(Physics2D.Simulate(dt), "Simulate");
        Record();
        End();
        complete = stage == sections.Length;
        if (complete)
        {
            Check(drag.position.x > -3.8f, "Dragged sled");
            Physics2D.simulationMode = previous;
            Destroy(drag.gameObject); Destroy(rotor.gameObject);
        }
    }
}
