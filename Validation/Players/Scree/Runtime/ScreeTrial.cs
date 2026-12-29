using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class ScreeTrial : MonoBehaviour
{
    public CharacterController motor;
    public Collider floor, wall;
    readonly int[] layers = new int[4];
    readonly float[] lengths = new float[4];
    readonly Vector3[] points = new Vector3[4], normals = new Vector3[4], directions = new Vector3[4];
    int tick, countHits;
    public int count, stage, checks;
    public int[] sections = new int[13];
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
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;


    void Start()
    {
        Physics.SyncTransforms();
        ReadSettings();
        Check(motor.enabled && motor.gameObject == gameObject,"Missing controller");
        End();
    }

    void ReadSettings()
    {
        Note(motor.enabled);
        Note(motor.center);
        Note(motor.height);
        Note(motor.radius);
        Note(motor.skinWidth);
        Note(motor.slopeLimit);
        Note(motor.stepOffset);
        Note(motor.minMoveDistance);
        Note(motor.detectCollisions);
        Note(motor.enableOverlapRecovery);
        Note(motor.bounds.center);
        Note(motor.bounds.size);
    }

    void Place(Vector3 p)
    {
        motor.enabled = false;
        transform.position = p;
        motor.enabled = true;
        Physics.SyncTransforms();
    }

    void OnControllerColliderHit(ControllerColliderHit hit)
    {
        int i = countHits++;
        if (i>=4) return;
        layers[i] = hit.gameObject.layer;
        normals[i] = hit.normal;
        directions[i] = hit.moveDirection;
        lengths[i] = hit.moveLength;
        points[i] = hit.point;
        if (hit.controller != motor || hit.collider.gameObject != hit.gameObject ||
            hit.transform != hit.gameObject.transform || hit.rigidbody != hit.collider.attachedRigidbody ||
            (hit.collider == wall && !hit.rigidbody) ||
            hit.collider.isTrigger) failure = "Controller callback";
    }

    void Snapshot()
    {
        Check(motor.isGrounded == ((motor.collisionFlags & CollisionFlags.Below) != 0),"Ground state");
        Note((int)motor.collisionFlags);
        Note(motor.isGrounded);
        Note(transform.position);
        Note(motor.velocity);
        Note(countHits);
        for (int i=0;i<4;i++) {
            Note(i<countHits ? layers[i] : 0);
            Note(i<countHits ? points[i] : Vector3.zero);
            Note(i<countHits ? normals[i] : Vector3.zero);
            Note(i<countHits ? directions[i] : Vector3.zero);
            Note(i<countHits ? lengths[i] : 0);
        }
        countHits = 0;
    }

    void Step(Vector3 displacement)
    {
        var result = motor.Move(displacement);
        Check(result == motor.collisionFlags,"Move flags");
        Note((int)result);
        Snapshot();
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 1:
                Step(new Vector3(0,-.1f,0));
                break;
            case 2:
                Step(new Vector3(0,-.3f,.62f));
                break;
            case 3:
                Step(new Vector3(0,-.1f,.5f));
                break;
            case 4:
                Step(new Vector3(2.4f,-.1f,.8f));
                break;
            case 5:
                Step(new Vector3(0,-6,0));
                break;
            case 6:
                Place(new Vector3(0,.2f,-2));
                Step(Vector3.up*4);
                Step(Vector3.down*6);
                break;
            case 7:
                Physics.IgnoreCollision(motor,wall);
                Note(Physics.GetIgnoreCollision(motor,wall));
                Step(new Vector3(3,-.05f,0));
                Physics.IgnoreCollision(motor,wall,false);
                Note(Physics.GetIgnoreCollision(motor,wall));
                Step(new Vector3(-2,-.05f,0));
                break;
            case 8:
                Place(new Vector3(0,.6f,-2));
                motor.radius = .24f;
                motor.height = 1.4f;
                motor.center = new Vector3(.04f,.7f,0);
                motor.minMoveDistance = .008f;
                motor.slopeLimit = 29;
                motor.stepOffset = .18f;
                motor.skinWidth = .015f;
                motor.detectCollisions = false;
                motor.enableOverlapRecovery = false;
                Physics.SyncTransforms();
                ReadSettings();
                Step(new Vector3(.006f,0,0));
                Step(new Vector3(3,0,0));
                motor.detectCollisions = true;
                motor.enableOverlapRecovery = true;
                break;
            case 9:
                if (tick==0) Place(new Vector3(0,.46f,-4));
                Note(motor.SimpleMove(new Vector3(tick<12 ? 2f : -1f,5,0)));
                Snapshot();
                if (++tick < 21) return;
                break;
            case 10:
                Place(new Vector3(-5,2.2f,0));
                Step(Vector3.down*2);
                Step(new Vector3(.4f,-.2f,0));
                Step(new Vector3(.5f,-.35f,0));
                break;
            case 11:
                Place(new Vector3(-5,2.2f,0));
                motor.slopeLimit = 8;
                Step(Vector3.down*2);
                Step(new Vector3(.5f,-.35f,0));
                break;
            case 12:
                Place(new Vector3(0,.25f,.02f));
                motor.stepOffset = .08f;
                Step(Vector3.down);
                Step(new Vector3(0,-.04f,.65f));
                break;
        }
        tick = 0;
        End();
        complete = stage == sections.Length;
    }
}
