using System;
using UnityEngine;
using Unity.Collections;
using Unity.Jobs;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class TumblerTrial : MonoBehaviour
{
    public Rigidbody left, right;
    public SphereCollider inner, outer;
    public BoxCollider plate, sensor;
    public GameObject indicator;
    const float Dt = .02f;
    int seen, headers, pairs, errors;
    float charge;
    Reading a, b;
    NativeArray<Reading> work;
    NativeArray<ContactPairPoint> scratch;
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    // Reduce a physics step into impact data a game can use without
    // touching managed colliders on a worker thread.
    struct Reading
    {
        public int enters, stays, exits, points, faces;
        public float separation;
        public Vector3 contact, normal, impulse, sum, speed, spin;
    }

    struct PressureJob : IJobParallelFor
    {
        [ReadOnly] public NativeArray<ContactPairHeader>.ReadOnly headers;
        [WriteOnly] public NativeArray<Reading> output;
        public void Execute(int index)
        {
            var h = headers[index];
            var r = new Reading();
            bool forward = h.bodyEntityId != EntityId.None;
            float sign = forward ? 1f : -1f;
            r.speed = sign * (h.bodyLinearVelocity - h.otherBodyLinearVelocity);
            r.spin = sign * (h.bodyAngularVelocity - h.otherBodyAngularVelocity);
            for (int i = 0; i < h.pairCount; ++i)
            {
                ref readonly var pair = ref h.GetContactPair(i);
                if (pair.isCollisionEnter) r.enters++;
                if (pair.isCollisionStay) r.stays++;
                if (pair.isCollisionExit) r.exits++;
                r.sum += sign * pair.impulseSum;
                for (int j = 0; j < pair.contactCount; ++j)
                {
                    ref readonly var pt = ref pair.GetContactPoint(j);
                    r.points++;
                    r.contact += pt.position;
                    r.separation += pt.separation;
                    r.normal += sign * pt.normal;
                    r.impulse += sign * pt.impulse;
                    if (pair.GetContactPointFaceIndex(j) != uint.MaxValue) r.faces++;
                }
            }
            output[index] = r;
        }
    }

    void Collect(PhysicsScene scene, NativeArray<ContactPairHeader>.ReadOnly batch)
    {
        seen++;
        if (scene != Physics.defaultPhysicsScene || batch.Length > work.Length) { errors++; return; }
        var job = new PressureJob { headers = batch, output = work };
        var fence = job.Schedule(batch.Length, 1);
        fence.Complete();
        for (int i = 0; i < batch.Length; ++i)
        {
            headers++;
            var h = batch[i];
            var active = h.body ? h.body : h.otherBody;
            var id = h.body ? h.bodyEntityId : h.otherBodyEntityId;
            if (active == left) a = work[i];
            else if (active == right) b = work[i];
            else { errors++; continue; }
            if (id != active.GetEntityId()) errors++;
            for (int j = 0; j < h.pairCount; ++j)
            {
                pairs++;
                ref readonly var pair = ref h.GetContactPair(j);
                if (pair.collider == sensor || pair.otherCollider == sensor ||
                    (pair.collider != plate && pair.otherCollider != plate)) errors++;
                if (pair.collider.GetEntityId() != pair.colliderEntityId ||
                    pair.otherCollider.GetEntityId() != pair.otherColliderEntityId) errors++;
                if (pair.contactCount > scratch.Length) { errors++; continue; }
                pair.CopyToNativeArray(scratch);
                for (int p = 0; p < pair.contactCount; ++p)
                {
                    var copy = scratch[p];
                    ref readonly var original = ref pair.GetContactPoint(p);
                    if (copy.normal != original.normal || copy.position != original.position ||
                        copy.impulse != original.impulse || copy.separation != original.separation) errors++;
                }
            }
        }
    }

    void Write(Reading r)
    {
        Note(r.enters); Note(r.stays); Note(r.exits); Note(r.points); Note(r.faces);
        Note(r.separation); Note(r.contact); Note(r.normal); Note(r.impulse);
        Note(r.sum); Note(r.speed); Note(r.spin);
    }

    void Place(float y, float impact)
    {
        left.position = new Vector3(-1, y, 0);
        right.position = new Vector3(1, y, 0);
        left.linearVelocity = Vector3.down * impact;
        right.linearVelocity = Vector3.down * impact * .5f;
        left.WakeUp();
        right.WakeUp();
    }

    void Tick(bool split)
    {
        seen = headers = pairs = errors = 0;
        a = b = default;
        if (split)
        {
            var scene = Physics.defaultPhysicsScene;
            scene.RunSimulationStages(Dt, SimulationStage.PrepareSimulation | SimulationStage.RunSimulation, SimulationOption.All);
            Check(seen == 0, "Early publication");
            scene.RunSimulationStages(Dt, SimulationStage.PublishSimulationResults, SimulationOption.None);
        }
        else Physics.Simulate(Dt);
        Check(errors == 0, "Unexpected contact");
        Check(pairs == a.enters + a.stays + a.exits + b.enters + b.stays + b.exits, "Missing pair");
        charge += Mathf.Abs(a.sum.y) + Mathf.Abs(b.sum.y) + .5f * (a.enters + b.enters);
        indicator.SetActive(charge >= .5f);
        Note(seen); Note(headers); Note(pairs); Note(errors); Note(charge); Note(indicator.activeSelf);
        Write(a); Write(b);
        Note(left.position); Note(right.position); Note(left.linearVelocity); Note(right.linearVelocity);
    }

    void Drop(int mode)
    {
        Place(4f, 0f);
        Physics.Simulate(Dt);
        plate.providesContacts = mode >= 3;
        inner.providesContacts = mode == 1 || mode == 2;
        outer.providesContacts = mode == 2;
        sensor.providesContacts = true;
        charge = 0;
        var listen = mode != 5;
        if (listen) Physics.ContactEvent += Collect;
        try
        {
            Place(.499f, .8f);
            Tick(false);
            Tick(true);
            Tick(false);
            Place(4f, 0f);
            Tick(true);
            Tick(false);
            if (listen && mode != 0) Check(indicator.activeSelf,"Indicator did not light");
            else Check(!indicator.activeSelf,"Filtered contact lit the indicator");
        }
        finally { if (listen) Physics.ContactEvent -= Collect; }
        End();
    }

    void Start()
    {
        var mode = Physics.simulationMode;
        Physics.simulationMode = SimulationMode.Script;
        work = new NativeArray<Reading>(8, Allocator.Persistent);
        scratch = new NativeArray<ContactPairPoint>(16, Allocator.Persistent);
        try
        {
            Physics.SyncTransforms();
            for (int i = 0; i < 6; ++i)
            {
                left.mass = i == 4 ? 2f : 1f;
                Drop(i);
            }
            complete = true;
        }
        finally { work.Dispose(); scratch.Dispose(); Physics.simulationMode = mode; }
    }
}
