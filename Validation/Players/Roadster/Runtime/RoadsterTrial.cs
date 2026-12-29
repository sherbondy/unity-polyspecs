using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RoadsterTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[60];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Rigidbody blue, red;
    public WheelCollider[] wheels;
    public Transform late, physics, adaptive;
    int steps;

    void FixedUpdate() => ++steps;

    void Target(Transform tr)
    {
        Note(tr.position);
        Note(tr.forward);
    }

    void Vehicle(Rigidbody body)
    {
        Note(body.position);
        Note(body.rotation);
        Note(body.linearVelocity);
        Note(body.angularVelocity);
        Note((int)body.interpolation);
        Target(body.transform);
    }

    void Axle(WheelCollider wheel)
    {
        Note(wheel.motorTorque);
        Note(wheel.brakeTorque);
        Note(wheel.steerAngle);
        Note(wheel.rpm);
        Note(wheel.sprungMass);
        bool hasHit = wheel.GetGroundHit(out var contact);
        Note(hasHit);
        Note(hasHit ? contact.force : 0f);
        Note(hasHit ? contact.forwardSlip : 0f);
        Note(hasHit ? contact.sidewaysSlip : 0f);
        wheel.GetWorldPose(out var center, out var rot);
        Note(center);
        Note(rot * Vector3.right);
    }

    void LateUpdate()
    {
        if (complete) return;
        Note(steps);
        Note(Time.deltaTime);
        Note(Time.fixedDeltaTime);
        Note(Time.time - Time.fixedTime);
        Vehicle(blue);
        Vehicle(red);
        foreach (var wheel in wheels) Axle(wheel);
        Target(late);
        Target(physics);
        Target(adaptive);
        Check(blue != red && late != physics && late != adaptive, "Distinct targets");
        End();
        if (stage == sections.Length)
        {
            Check(steps > 90 && blue.linearVelocity.sqrMagnitude > 1f, "Vehicles advanced");
            complete = true;
        }
    }
}
