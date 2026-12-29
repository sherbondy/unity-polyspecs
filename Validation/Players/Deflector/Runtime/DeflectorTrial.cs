using System;
using UnityEngine;
using Unity.Collections;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class DeflectorTrial : MonoBehaviour
{
    public Rigidbody ball;
    public SphereCollider shell;
    public BoxCollider shield;
    public GameObject target;
    const float Dt = .02f;
    EntityId mover, source, floor;
    int mode, changes, impacts, collisions, ccd, failures;
    float torque;
    Reading state;
    Vector3 incoming, spin, relative, total;
    struct Reading
    {
        public Vector3 point, normal, target, center, other, linear, angular;
        public Quaternion spin, orientation;
        public float separation, friction, dynamicFriction, bounce, cap;
        public ModifiableMassProperties mass;
        public bool primitive;
    }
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

    // Guard access to managed objects. Unity can run both callbacks on
    // worker threads. Keep only scalar values, entity IDs and vectors here.
    void Adjust(PhysicsScene scene, NativeArray<ModifiableContactPair> pairs)
    {
        for (int i = 0; i < pairs.Length; ++i)
        {
            var pair = pairs[i];
            bool forward = pair.colliderEntityId == source;
            if ((forward ? pair.otherColliderEntityId : pair.colliderEntityId) != floor ||
                (forward ? pair.bodyEntityId : pair.otherBodyEntityId) != mover ||
                (forward ? pair.otherBodyEntityId : pair.bodyEntityId) != EntityId.None) failures++;
            float sign = forward ? 1f : -1f;
            changes++;
            state.center = forward ? pair.position : pair.otherPosition;
            state.other = forward ? pair.otherPosition : pair.position;
            state.spin = forward ? pair.rotation : pair.otherRotation;
            state.orientation = forward ? pair.otherRotation : pair.rotation;
            state.linear = sign * (pair.bodyVelocity - pair.otherBodyVelocity);
            state.angular = sign * (pair.bodyAngularVelocity - pair.otherBodyAngularVelocity);
            if (mode == 6)
            {
                var scale = pair.massProperties;
                scale.inverseMassScale = .5f;
                scale.otherInverseMassScale = .25f;
                scale.inverseInertiaScale = .75f;
                scale.otherInverseInertiaScale = 1.5f;
                pair.massProperties = scale;
            }
            state.mass = pair.massProperties;
            for (int j = 0; j < pair.contactCount; ++j)
            {
                impacts++;
                if (mode == 1 || mode == 9) pair.IgnoreContact(j);
                if (mode == 2) pair.SetMaxImpulse(j, 1f);
                if (mode == 3) pair.SetBounciness(j, .75f);
                if (mode == 4 || mode == 5)
                {
                    pair.SetTargetVelocity(j, sign * Vector3.right * 2f);
                    pair.SetDynamicFriction(j, mode == 4 ? .35f : 0f);
                    pair.SetStaticFriction(j, mode == 4 ? .5f : 0f);
                }
                if (mode == 7)
                {
                    pair.SetPoint(j, pair.GetPoint(j) + new Vector3(.012f, 0, 0));
                    pair.SetNormal(j, sign * new Vector3(.6f, .8f, 0));
                    pair.SetSeparation(j, -.01f);
                }
                state.point = pair.GetPoint(j);
                state.normal = sign * pair.GetNormal(j);
                state.target = sign * pair.GetTargetVelocity(j);
                state.separation = pair.GetSeparation(j);
                state.friction = pair.GetStaticFriction(j);
                state.dynamicFriction = pair.GetDynamicFriction(j);
                state.bounce = pair.GetBounciness(j);
                state.cap = Mathf.Min(1e6f, pair.GetMaxImpulse(j));
                state.primitive = pair.GetFaceIndex(j) == uint.MaxValue;
            }
        }
    }

    void Swept(PhysicsScene scene, NativeArray<ModifiableContactPair> pairs)
    {
        ccd += pairs.Length;
        Adjust(scene, pairs);
    }

    void OnCollisionEnter(Collision hit)
    {
        collisions++;
        if (hit.thisCollider != shell || hit.collider != shield ||
            hit.thisGameObject != gameObject || hit.thisTransform != transform ||
            hit.thisBody != ball || hit.thisRigidbody != ball || hit.body != null ||
            hit.thisArticulationBody != null || hit.articulationBody != null) failures++;
        incoming = hit.thisLinearVelocity - hit.linearVelocity;
        spin = hit.thisAngularVelocity - hit.angularVelocity;
        relative = hit.relativeVelocity;
        total = hit.impulse;
    }

    void Serve(int selection)
    {
        mode = selection;
        bool fast = mode >= 8;
        ball.position = new Vector3(0, 4, 0);
        ball.rotation = Quaternion.identity;
        ball.linearVelocity = Vector3.zero;
        ball.angularVelocity = Vector3.zero;
        Physics.Simulate(Dt);
        changes = impacts = collisions = ccd = failures = 0;
        state = default;
        incoming = spin = relative = total = Vector3.zero;
        ball.collisionDetectionMode = fast ? CollisionDetectionMode.Continuous : CollisionDetectionMode.Discrete;
        ball.position = new Vector3(0, fast ? 2f : .499f, 0);
        ball.linearVelocity = Vector3.down * (fast ? 180f : 5f);
        ball.angularVelocity = new Vector3(0, fast ? 0f : 1f, 0);
        ball.WakeUp();
        Physics.Simulate(Dt);
        target.SetActive(ball.linearVelocity.y > 1f);
        Check(failures == 0, "Contact identity");
        Check(changes > 0 && impacts > 0, "Contact modification");
        Check((ccd > 0) == fast, "Continuous callback");
        Check(target.activeSelf == (mode == 3), "Bounce target");
        Note(changes); Note(impacts); Note(ccd); Note(collisions); Note(failures);
        Note(state.point); Note(state.normal); Note(state.target);
        Note(state.center); Note(state.other); Note(state.linear); Note(state.angular);
        Note(state.spin); Note(state.orientation);
        Note(state.separation); Note(state.friction); Note(state.dynamicFriction);
        Note(state.bounce); Note(state.cap); Note(state.primitive);
        Note(state.mass.inverseMassScale); Note(state.mass.inverseInertiaScale);
        Note(state.mass.otherInverseMassScale); Note(state.mass.otherInverseInertiaScale);
        Note(incoming); Note(spin); Note(relative); Note(total);
        Note(ball.position); Note(ball.rotation); Note(ball.linearVelocity); Note(ball.angularVelocity);
        Note(target.activeSelf);
        Physics.defaultPhysicsScene.ReleaseLastSimulationStepBuffers();
        End();
    }

    void Start()
    {
        var before = Physics.simulationMode;
        Physics.simulationMode = SimulationMode.Script;
        mover = ball.GetEntityId();
        source = shell.GetEntityId();
        floor = shield.GetEntityId();
        shield.hasModifiableContacts = true;
        Physics.ContactModifyEvent += Adjust;
        Physics.ContactModifyEventCCD += Swept;
        try
        {
            Physics.SyncTransforms();
            Check(shield.hasModifiableContacts, "Plate setting");
            for (int i = 0; i < 10; ++i) Serve(i);
        }
        finally
        {
            Physics.ContactModifyEvent -= Adjust;
            Physics.ContactModifyEventCCD -= Swept;
            shield.hasModifiableContacts = false;
            Physics.simulationMode = before;
        }
        complete = true;
    }
}
