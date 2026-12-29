using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class FlywheelTrial : MonoBehaviour
{
    public Rigidbody rotor;
    public SphereCollider shell;
    SimulationMode original;
    public int count, stage, checks;
    public int[] sections = new int[68];
    public float[] samples = new float[15360];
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

    const float dt = .02f;
    readonly Vector3 arm = new Vector3(.35f,-.41f,.12f);

    void Start()
    {
        original = Physics.simulationMode;
        Physics.simulationMode = SimulationMode.Script;
        Physics.SyncTransforms();
        RotorAxes();
        rotor.maxAngularVelocity = 18;
        rotor.maxLinearVelocity = 30;
        rotor.centerOfMass = new Vector3(.05f,0,.25f);
        rotor.inertiaTensor = new Vector3(.8f,1.2f,1.5f);
        rotor.inertiaTensorRotation = Quaternion.Euler(10,30,4);
        RotorAxes();
        End();
    }

    void Orientation()
    {
        Note(rotor.rotation);
        Note(rotor.inertiaTensorRotation);
        Note(rotor.inertiaTensor);
        Note(rotor.mass);
    }

    void RotorAxes()
    {
        Note(rotor.mass);
        Note(rotor.inertiaTensor);
        Note(rotor.centerOfMass);
        Note(rotor.worldCenterOfMass);
        Note(rotor.automaticCenterOfMass);
        Note(rotor.automaticInertiaTensor);
    }

    void SetPose()
    {
        rotor.linearVelocity = Vector3.zero;
        rotor.angularVelocity = Vector3.zero;
        rotor.position = new Vector3(.25f,.2f,.3f);
        rotor.rotation = Quaternion.Euler(-10,30,5);
        rotor.WakeUp();
        Physics.SyncTransforms();
    }

    void Observe()
    {
        Check(rotor.mass>0 && rotor.rotation.x is >= -1 and <= 1,"Body state");
        Note(rotor.position);
        Note(rotor.rotation * Vector3.up);
        Note(rotor.rotation * Vector3.forward);
        Note(rotor.worldCenterOfMass);
        Note(rotor.linearVelocity);
        Note(rotor.angularVelocity);
        Note(rotor.GetPointVelocity(rotor.position+arm));
        Note(rotor.GetRelativePointVelocity(arm));
        Note(rotor.IsSleeping());
        Note(rotor.isKinematic);
        Note(rotor.detectCollisions);
        Note((int)rotor.constraints);
    }

    void Push(ForceMode mode)
    {
        rotor.AddForce(.6f,-.3f,.75f,mode);
        rotor.AddTorque(.4f,-.05f,.7f,mode);
        rotor.AddRelativeForce(new Vector3(.5f,.5f,-.2f),mode);
        rotor.AddRelativeTorque(new Vector3(.3f,.15f,.7f),mode);
    }

    void Accumulators()
    {
        Note(rotor.GetAccumulatedForce(dt));
        Note(rotor.GetAccumulatedTorque(dt));
        Note(rotor.GetAccumulatedForce(.1f));
        Note(rotor.GetAccumulatedTorque(.1f));
    }

    void Update()
    {
        if (complete) return;
        if (!rotor.isKinematic) SetPose();
        switch (stage)
        {
            case 1: Push(ForceMode.Force); break;
            case 2: Push(ForceMode.Impulse); break;
            case 3: Push(ForceMode.Acceleration); break;
            case 4: Push(ForceMode.VelocityChange); break;
            case 5:
                rotor.AddForceAtPosition(new Vector3(.15f,.75f,-.4f),rotor.position+arm,ForceMode.Impulse);
                rotor.AddForceAtPosition(Vector3.up,rotor.worldCenterOfMass);
                break;
            case 6:
                shell.radius = .62f;
                rotor.ResetCenterOfMass();
                rotor.ResetInertiaTensor();
                rotor.SetDensity(2);
                RotorAxes();
                rotor.AddRelativeForce(-.2f,.1f,.48f);
                rotor.AddRelativeTorque(.34f,.45f,-.2f);
                break;
            case 7:
                rotor.AddExplosionForce(1,new Vector3(-1,0,1.5f),4,.5f,ForceMode.Impulse);
                rotor.AddExplosionForce(60,new Vector3(12,-5,-3),1);
                break;
            case 8:
                rotor.AddExplosionForce(2,rotor.worldCenterOfMass+arm*.2f,2);
                break;
            case 9:
                rotor.AddExplosionForce(4,new Vector3(1,-2,.7f),0);
                break;
            case 10:
                rotor.maxLinearVelocity = 2;
                rotor.maxAngularVelocity = .7f;
                rotor.angularVelocity = new Vector3(.4f,1.6f,-.3f);
                rotor.linearVelocity = new Vector3(4,2,-1);
                rotor.AddForce(Vector3.up*4,ForceMode.Impulse);
                Note(rotor.maxLinearVelocity);
                Note(rotor.maxAngularVelocity);
                break;
            case 11:
                rotor.Sleep();
                Note(rotor.IsSleeping());
                rotor.linearDamping = 2;
                rotor.angularDamping = 3;
                rotor.AddTorque(Vector3.right);
                Note(rotor.IsSleeping());
                break;
            case 12:
                rotor.freezeRotation = true;
                Note(rotor.freezeRotation);
                rotor.constraints = RigidbodyConstraints.FreezeRotationY | RigidbodyConstraints.FreezePositionZ;
                rotor.AddRelativeTorque(Vector3.up);
                rotor.AddForce(Vector3.one);
                break;
            case 13:
                rotor.constraints = RigidbodyConstraints.None;
                rotor.isKinematic = true;
                rotor.detectCollisions = false;
                rotor.Move(new Vector3(1.2f,.1f,-.12f),Quaternion.Euler(0,40,0));
                break;
            case 14:
                rotor.isKinematic = false;
                rotor.detectCollisions = true;
                rotor.linearVelocity = Vector3.zero;
                rotor.angularVelocity = Vector3.zero;
                rotor.AddForce(Vector3.back*2,ForceMode.Impulse);
                break;
            case 15:
            case 16:
            case 17:
            case 18:
            case 19:
            case 20:
            case 21:
            case 22:
                rotor.constraints = RigidbodyConstraints.None;
                if(stage==15 || stage==16)rotor.rotation=Quaternion.identity;
                if(stage==19 || stage==20)rotor.rotation=Quaternion.Euler(18,30,-25);
                if(stage==21 || stage==22)rotor.rotation=Quaternion.Euler(0,0,45);
                Physics.SyncTransforms();
                rotor.constraints = RigidbodyConstraints.FreezeRotationY;
                Note(rotor.rotation);
                Note(rotor.inertiaTensorRotation);
                Note(rotor.inertiaTensor);
                if((stage & 1)==1)rotor.AddRelativeTorque(Vector3.up);
                else rotor.AddTorque(new Vector3(1,.4f,-.5f));
                break;
            case 23:
            case 24:
            case 25:
            case 26:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.mass=2;
                rotor.maxLinearVelocity=20;
                rotor.maxAngularVelocity=20;
                rotor.angularDamping=0;
                rotor.linearDamping=0;
                rotor.inertiaTensor=new Vector3(1,2,4);
                rotor.inertiaTensorRotation=Quaternion.identity;
                // Queued loads keep their original acceleration if the
                // physical properties change before the solver runs.
                Push(stage==23 ? ForceMode.Force : stage==24 ? ForceMode.Impulse :
                    stage==25 ? ForceMode.Acceleration : ForceMode.VelocityChange);
                Accumulators();
                rotor.mass=3;
                rotor.rotation=Quaternion.Euler(30,0,45);
                rotor.inertiaTensor=new Vector3(2,1,3);
                rotor.inertiaTensorRotation=Quaternion.Euler(15,35,0);
                Physics.SyncTransforms();
                Accumulators();
                rotor.AddTorque(new Vector3(.3f,.8f,-.5f),ForceMode.Impulse);
                break;
            case 27:
            case 28:
            case 29:
            case 30:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.identity;
                rotor.inertiaTensor=new Vector3(1,2,4);
                rotor.inertiaTensorRotation=Quaternion.identity;
                Physics.SyncTransforms();
                rotor.constraints=RigidbodyConstraints.FreezeRotationY;
                Push(stage==27 ? ForceMode.Force : stage==28 ? ForceMode.Impulse :
                    stage==29 ? ForceMode.Acceleration : ForceMode.VelocityChange);
                break;
            case 31:
            case 32:
            case 33:
            case 34:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.Euler(-10,30,5);
                rotor.ResetInertiaTensor();
                Physics.SyncTransforms();
                rotor.constraints=RigidbodyConstraints.FreezeRotationY;
                Note(rotor.rotation);
                Note(rotor.inertiaTensorRotation);
                Note(rotor.inertiaTensor);
                rotor.AddTorque(new Vector3(1,.4f,-.5f),stage==31?ForceMode.Impulse:
                    stage==32?ForceMode.VelocityChange:stage==33?ForceMode.Acceleration:ForceMode.Force);
                break;
            case 35:
            case 36:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.identity;
                rotor.inertiaTensor=new Vector3(1,2,4);
                rotor.inertiaTensorRotation=Quaternion.identity;
                Physics.SyncTransforms();
                Push(ForceMode.Force);
                Push(ForceMode.Impulse);
                Accumulators();
                if(stage==35)rotor.Sleep();
                else {
                    rotor.isKinematic=true;
                    rotor.isKinematic=false;
                }
                Note(rotor.IsSleeping());
                break;
            case 37:
            case 38:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.mass=3;
                rotor.rotation=stage==37 ? Quaternion.Euler(-10,30,5) : Quaternion.Euler(32,-10,5);
                Note(rotor.rotation);
                Note(rotor.transform.rotation);
                Note(rotor.inertiaTensorRotation);
                rotor.ResetInertiaTensor();
                Note(rotor.rotation);
                Note(rotor.transform.rotation);
                Note(rotor.inertiaTensorRotation);
                Physics.SyncTransforms();
                Note(rotor.rotation);
                Note(rotor.transform.rotation);
                rotor.constraints=RigidbodyConstraints.FreezeRotationY;
                Note(rotor.rotation);
                Note(rotor.transform.rotation);
                Note(rotor.inertiaTensorRotation);
                rotor.angularVelocity=new Vector3(1,.4f,-.5f);
                break;
            case 39:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.mass=1.5f;
                rotor.inertiaTensor=new Vector3(2,.6f,1);
                rotor.inertiaTensorRotation=Quaternion.Euler(30,40,50);
                rotor.AddTorque(new Vector3(2,-3,1),ForceMode.Impulse);
                Accumulators();
                rotor.constraints=RigidbodyConstraints.FreezeRotationX|RigidbodyConstraints.FreezeRotationZ;
                rotor.angularVelocity = new Vector3(.3f,.6f,-.3f);
                break;
            case 40:
            case 41:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.linearVelocity=Vector3.up;
                rotor.angularVelocity=new Vector3(1,1,-1);
                rotor.AddForce(Vector3.right);
                Note(rotor.linearVelocity);
                Note(rotor.angularVelocity);
                rotor.isKinematic=true;
                Note(rotor.linearVelocity);
                Note(rotor.angularVelocity);
                Note(rotor.IsSleeping());
                if (stage==41) {
                    Physics.Simulate(dt);
                    Note(rotor.linearVelocity);
                    Note(rotor.angularVelocity);
                    Note(rotor.IsSleeping());
                }
                rotor.isKinematic=false;
                break;
            case 42:
            case 43:
            case 44:
            case 45:
                Orientation();
                rotor.constraints=RigidbodyConstraints.None;Orientation();
                rotor.rotation=Quaternion.identity;Orientation();
                rotor.mass=2;Orientation();
                rotor.inertiaTensor=new Vector3(2,3,4);Orientation();
                rotor.inertiaTensorRotation=Quaternion.Euler(0,0,90);Orientation();
                Physics.SyncTransforms();Orientation();
                rotor.constraints=RigidbodyConstraints.FreezeRotationX|RigidbodyConstraints.FreezePositionY;Orientation();
                Note(rotor.rotation);
                Note(rotor.inertiaTensorRotation);
                Note(rotor.inertiaTensor);
                rotor.AddTorque(Vector3.one, stage==42 ? ForceMode.Force : stage==43 ? ForceMode.Impulse :
                    stage==44 ? ForceMode.Acceleration : ForceMode.VelocityChange);
                break;
            case 46:
            case 47:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.Euler(10,25,30);
                rotor.mass=2;
                rotor.inertiaTensor=new Vector3(.5f,1.3f,1);
                rotor.inertiaTensorRotation=Quaternion.Euler(14,-10,33);
                Note(rotor.rotation);
                Note(rotor.inertiaTensorRotation);
                Physics.SyncTransforms();
                rotor.constraints=RigidbodyConstraints.FreezeRotationZ;
                Note(rotor.rotation);
                Note(rotor.inertiaTensorRotation);
                Note(rotor.inertiaTensor);
                rotor.AddTorque(Vector3.one, stage==46 ? ForceMode.Impulse : ForceMode.VelocityChange);
                break;
            case 48:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.isKinematic=true;
                rotor.Move(Vector3.forward,Quaternion.Euler(0,0,55));
                Note(rotor.IsSleeping());
                rotor.isKinematic=false;
                break;
            case 49:
            case 50:
            case 51:
            case 52:
            case 53:
            case 54:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.identity;
                rotor.inertiaTensor=new Vector3(1,2,3);
                rotor.inertiaTensorRotation=Quaternion.identity;
                rotor.centerOfMass=stage==49 || stage==50 ? Vector3.zero : new Vector3(.1f,.2f,.15f);
                rotor.position=Vector3.zero;
                Physics.Simulate(dt);
                rotor.position=new Vector3(1,2,3);
                rotor.rotation=Quaternion.Euler(10,20,30);
                Note(rotor.position);
                Note(rotor.worldCenterOfMass);
                Note(rotor.rotation);
                if (stage==50 || stage==52)rotor.PublishTransform();
                rotor.constraints=stage==53?RigidbodyConstraints.FreezeRotation:
                    stage==54?RigidbodyConstraints.FreezePosition|RigidbodyConstraints.FreezeRotationZ:
                    RigidbodyConstraints.FreezePositionX|RigidbodyConstraints.FreezePositionY;
                Note(rotor.position);
                Note(rotor.worldCenterOfMass);
                Note(rotor.rotation);
                rotor.position+=new Vector3(.15f,.2f,.3f);
                Note(rotor.worldCenterOfMass);
                rotor.AddTorque(Vector3.one);
                break;
            case 55:
                rotor.constraints=RigidbodyConstraints.None;
                for(int i=0;i<10;i++)
                {
                    rotor.inertiaTensorRotation=Quaternion.Euler(-16+i*7,4-i*5,25-i);
                    rotor.rotation=Quaternion.Euler(-45+13*i,10+i,5-13*i);
                    Note(rotor.rotation);
                    Note(rotor.inertiaTensorRotation);
                    rotor.constraints=i%2==0?RigidbodyConstraints.FreezeRotationY:RigidbodyConstraints.FreezeRotationZ;
                    Note(rotor.rotation);
                    Note(rotor.inertiaTensorRotation);
                    rotor.constraints=RigidbodyConstraints.None;
                    Note(rotor.rotation);
                }
                break;
            case 56:
            case 57:
            case 58:
            case 59:
            case 60:
            case 61:
            case 62:
            case 63:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.rotation=Quaternion.identity;
                rotor.position=Vector3.zero;
                rotor.centerOfMass=Vector3.zero;
                rotor.inertiaTensor=new Vector3(1,2,3);
                rotor.inertiaTensorRotation=Quaternion.identity;
                if((stage & 4)!=0)rotor.ResetCenterOfMass();
                Physics.Simulate(dt);
                rotor.position=new Vector3(1,2,3);
                rotor.constraints=RigidbodyConstraints.FreezeRotationY|RigidbodyConstraints.FreezePositionZ;
                Note(rotor.inertiaTensor);
                Note(rotor.rotation);
                if((stage&1)!=0)rotor.position+=Vector3.up;
                if((stage&2)!=0)rotor.rotation=Quaternion.Euler(0,0,45);
                Note(rotor.inertiaTensor);
                Note(rotor.rotation);
                Note(rotor.automaticCenterOfMass);
                Note(rotor.automaticInertiaTensor);
                rotor.AddTorque(Vector3.one);
                break;
            case 64:
            case 65:
            case 66:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.centerOfMass=Vector3.zero;
                rotor.rotation=Quaternion.identity;
                rotor.position=Vector3.zero;
                rotor.PublishTransform();
                rotor.position=new Vector3(1,2,3);
                rotor.constraints=RigidbodyConstraints.FreezePositionY;
                if (stage==64)rotor.PublishTransform();
                if (stage==65)rotor.transform.position=new Vector3(4,5,6);
                if (stage==66)rotor.constraints=RigidbodyConstraints.None;
                Physics.SyncTransforms();
                Note(rotor.position);
                Note(rotor.transform.position);
                break;
            case 67:
                rotor.constraints=RigidbodyConstraints.None;
                rotor.ResetCenterOfMass();
                for(int i=0;i<18;i++)
                {
                    rotor.mass=i%3==0?1.5f:i%3==1?2:3;
                    rotor.ResetInertiaTensor();
                    rotor.inertiaTensor=new Vector3(1,2,3);
                    rotor.inertiaTensorRotation=Quaternion.identity;
                    rotor.rotation=Quaternion.identity;
                    Note(rotor.rotation);
                    var rot=Quaternion.Euler(-45+13*i,10+i,5-13*i);
                    Note(rot);
                    rotor.rotation=rot;
                    Note(rotor.rotation);
                    rotor.ResetInertiaTensor();
                    Note(rotor.rotation);
                    Note(rotor.inertiaTensorRotation);
                    if (i>=9)
                    {
                        rotor.inertiaTensor=new Vector3(1,2,3);
                        rotor.inertiaTensorRotation=Quaternion.Euler(-18+i*4,20-i,25-i);
                    }
                    Note(rotor.rotation);
                    Note(rotor.inertiaTensorRotation);
                    rotor.constraints=i%2==0?RigidbodyConstraints.FreezeRotationY:RigidbodyConstraints.FreezeRotationZ;
                    Note(rotor.rotation);
                    Note(rotor.inertiaTensorRotation);
                    rotor.constraints=RigidbodyConstraints.None;
                    Note(rotor.rotation);
                    rotor.constraints=RigidbodyConstraints.FreezePositionY;
                    Note(rotor.rotation);
                    rotor.constraints=RigidbodyConstraints.None;
                }
                break;
        }
        if (!rotor.isKinematic) Accumulators();
        Observe();
        for (int i=0;i<5;i++)
        {
            Physics.Simulate(dt);
            Observe();
        }
        if (!rotor.isKinematic) Accumulators();
        End();
        if (stage == sections.Length)
        {
            Physics.simulationMode = original;
            complete = true;
        }
    }
}
