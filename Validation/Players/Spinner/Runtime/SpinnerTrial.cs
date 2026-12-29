using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SpinnerTrial : MonoBehaviour
{
    public Rigidbody2D rotor;
    public CircleCollider2D rim;
    SimulationMode2D original;
    public int count, stage, checks;
    public int[] sections = new int[14];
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

    const float dt=.02f;
    readonly Vector2 arm=new Vector2(.46f,.19f);

    void Note(Vector2 p) { Note(p.x); Note(p.y); }

    void Start()
    {
        original=Physics2D.simulationMode;
        Physics2D.simulationMode=SimulationMode2D.Script;
        Physics2D.SyncTransforms();
    }

    void Pose()
    {
        rotor.position=new Vector2(-1,2);
        rotor.SetRotation(Quaternion.Euler(0,0,35));
        rotor.linearVelocity=Vector2.zero;
        rotor.angularVelocity=0;
        rotor.WakeUp();
        Physics2D.SyncTransforms();
    }

    void Sample()
    {
        Check(rotor.IsAwake()!=rotor.IsSleeping(),"Sleep flags");
        Check(rim.attachedRigidbody==rotor,"Attachment");
        Note((int)rotor.bodyType);
        Note(rotor.position);
        Note(rotor.rotation);
        Note(rotor.linearVelocity);
        Note(rotor.angularVelocity);
        Note(rotor.totalForce);
        Note(rotor.totalTorque);
        Note(rotor.mass);
        Note(rotor.inertia);
        Note(rotor.centerOfMass);
        Note(rotor.worldCenterOfMass);
        Note(rotor.IsSleeping());
        Note(rotor.simulated);
        Note(rotor.freezeRotation);
        Note((int)rotor.constraints);
        Note(rotor.GetPoint(arm));
        Note(rotor.GetRelativePoint(arm));
        Note(rotor.GetVector(arm));
        Note(rotor.GetRelativeVector(arm));
        Note(rotor.GetPointVelocity(arm));
        Note(rotor.GetRelativePointVelocity(arm));
    }

    void Drive(ForceMode2D force)
    {
        rotor.AddRelativeForce(new Vector2(.4f,-.5f),force);
        rotor.AddRelativeForceX(.22f,force);
        rotor.AddRelativeForceY(-.1f,force);
        rotor.AddTorque(.13f,force);
    }

    void Update()
    {
        if (complete) return;
        if(stage<=5||stage==7||stage==8) Pose();
        switch (stage)
        {
            case 0:
                rotor.linearVelocityX=.9f;
                rotor.linearVelocityY=-.4f;
                rotor.angularVelocity=35;
                Check((rotor.GetPoint(rotor.GetRelativePoint(arm))-arm).sqrMagnitude<.00001f,"Point conversion");
                Check((rotor.GetVector(rotor.GetRelativeVector(arm))-arm).sqrMagnitude<.00001f,"Vector conversion");
                break;
            case 1:
                rotor.totalForce=Vector2.up*3;
                rotor.totalTorque=.84f;
                rotor.AddForce(new Vector2(-1,.5f));
                rotor.AddForceX(.4f);
                rotor.AddForceY(-.2f);
                rotor.AddTorque(-.24f);
                break;
            case 2: Drive(ForceMode2D.Force); break;
            case 3: Drive(ForceMode2D.Impulse); break;
            case 4:
                rotor.AddForceAtPosition(Vector2.up*.2f,rotor.position+arm,ForceMode2D.Impulse);
                rotor.AddForceAtPosition(Vector2.left,rotor.worldCenterOfMass);
                break;
            case 5:
                Drive(ForceMode2D.Force);
                rotor.Sleep();
                break;
            case 6:
                rotor.AddForceX(.5f,ForceMode2D.Impulse);
                rotor.AddTorque(.23f,ForceMode2D.Impulse);
                break;
            case 7:
                rotor.mass=1.5f;
                rotor.inertia=.3f;
                rotor.centerOfMass=arm;
                rotor.AddForceAtPosition(Vector2.up*.12f,rotor.position,ForceMode2D.Impulse);
                break;
            case 8:
                rotor.MovePositionAndRotation(new Vector2(-1.1f,2.1f),28);
                break;
            case 9:
                rotor.bodyType=RigidbodyType2D.Kinematic;
                rotor.useFullKinematicContacts=true;
                rotor.MovePositionAndRotation(new Vector2(-1.2f,1.98f),Quaternion.Euler(0,0,26));
                break;
            case 10:
                rotor.simulated=false;
                rotor.linearVelocityX=-1;
                rotor.angularVelocity=24;
                break;
            case 11:
                rotor.simulated=true;
                rotor.bodyType=RigidbodyType2D.Dynamic;
                rotor.useFullKinematicContacts=false;
                rotor.linearDamping=.2f;
                rotor.angularDamping=.8f;
                Drive(ForceMode2D.Impulse);
                break;
            case 12:
                rotor.constraints=RigidbodyConstraints2D.FreezeRotation|RigidbodyConstraints2D.FreezePositionY;
                rotor.AddForce(Vector2.one,ForceMode2D.Impulse);
                rotor.AddTorque(.7f,ForceMode2D.Impulse);
                break;
            case 13:
                rotor.freezeRotation=false;
                rotor.constraints=RigidbodyConstraints2D.None;
                rotor.angularVelocity=7;
                rotor.linearVelocity=Vector2.left;
                break;
        }
        Sample();
        for(int i=0;i<5;i++)
        {
            Check(Physics2D.Simulate(dt),"2D step");
            Sample();
        }
        End();
        if (stage==sections.Length)
        {
            Physics2D.simulationMode=original;
            complete=true;
        }
    }
}
