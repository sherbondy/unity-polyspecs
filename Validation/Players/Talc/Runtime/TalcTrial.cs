using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TalcTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[1152];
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

    public Rigidbody rotor;

    void Read()
    {
        Note(rotor.mass);
        Note(rotor.maxDepenetrationVelocity); Note(rotor.sleepThreshold);
        Note(rotor.solverIterations); Note(rotor.solverVelocityIterations);
        Note(rotor.automaticCenterOfMass); Note(rotor.automaticInertiaTensor);
        Note(rotor.centerOfMass); Note(rotor.inertiaTensor);
        Note(rotor.includeLayers.value); Note(rotor.excludeLayers.value);
        Note((int)rotor.collisionDetectionMode);
        Note(rotor.maxAngularVelocity);
        End();
    }

    void Record()
    {
        Note(rotor.GetAccumulatedForce()); Note(rotor.GetAccumulatedTorque());
        Note(rotor.GetAccumulatedForce(.0625f)); Note(rotor.GetAccumulatedTorque(.0625f));
        Note(rotor.linearVelocity); Note(rotor.angularVelocity);
        Note(rotor.position); Note(rotor.rotation);
        End();
    }

    void Start()
    {
        Physics.simulationMode = SimulationMode.Script;
        Time.fixedDeltaTime = .03125f;
        Physics.defaultContactOffset = .0125f;
        Physics.defaultMaxAngularSpeed = 9;
        Physics.defaultMaxDepenetrationVelocity = 11;
        Physics.defaultSolverIterations = 7;
        Physics.defaultSolverVelocityIterations = 3;
        Physics.sleepThreshold = .01f;
        Physics.queriesHitBackfaces = true;
        Physics.bounceThreshold = 3;
        Physics.invokeCollisionCallbacks = false;
        Physics.reuseCollisionCallbacks = true;
        Note(Physics.defaultContactOffset); Note(Physics.defaultMaxAngularSpeed);
        Note(Physics.defaultMaxDepenetrationVelocity);
        Note(Physics.defaultSolverIterations); Note(Physics.defaultSolverVelocityIterations);
        Note(Physics.sleepThreshold); Note(Physics.queriesHitBackfaces); Note(Physics.bounceThreshold);
        Note(Physics.invokeCollisionCallbacks); Note(Physics.reuseCollisionCallbacks);
        Note(Physics.generateOnTriggerStayEvents);
        var integration = Physics.GetCurrentIntegrationInfo();
        Note(!string.IsNullOrEmpty(integration.name)); Note(integration.isFallback);
        End();
        Physics.IgnoreLayerCollision(9, 10);
        Note(Physics.GetIgnoreLayerCollision(10, 9));
        Check(Physics.GetIgnoreLayerCollision(9, 10), "ignore");
        Physics.IgnoreLayerCollision(10, 9, false);
        Note(Physics.GetIgnoreLayerCollision(9, 10));
        Check(!Physics.GetIgnoreLayerCollision(10, 9), "restore"); End();

        Read();
        rotor.maxDepenetrationVelocity = 6;
        rotor.sleepThreshold = .0125f;
        rotor.solverIterations = 10;
        rotor.solverVelocityIterations = 4;
        rotor.automaticCenterOfMass = false;
        rotor.centerOfMass = Vector3.zero;
        rotor.automaticInertiaTensor = false;
        rotor.inertiaTensor = new Vector3(1, 2, 4);
        rotor.includeLayers = 1 << 10;
        rotor.excludeLayers = 1 << 9;
        rotor.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;
        rotor.maxAngularVelocity = 20;
        Read();
        rotor.AddForce(0, 1, 2);
        rotor.AddRelativeForce(1, 0, 2);
        rotor.AddTorque(1, 2, 3);
        rotor.AddRelativeTorque(0, 1, 0);
        Record();
        rotor.AddRelativeTorque(1, 0, 0, ForceMode.Impulse);
        rotor.AddRelativeForce(2, 1, 0, ForceMode.VelocityChange);
        rotor.AddExplosionForce(4, new Vector3(-2, 0, 0), 0, .5f);
        Record();
        Physics.Simulate(.03125f);
        Record();
        rotor.automaticInertiaTensor = true;
        rotor.automaticCenterOfMass = true;
        rotor.collisionDetectionMode = CollisionDetectionMode.Discrete;
        Read();
        rotor.Sleep();
        Record();
        complete = true;
    }
}
