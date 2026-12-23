#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using UnityEngine;
using Link=UnityEngine.ArticulationBody;
using Reduced=UnityEngine.ArticulationReducedSpace;
using Axis=UnityEngine.ArticulationDriveAxis;

// The same controller advances the Unity reference and standalone Lens.
// Sample after stepping. No expected positions or forces enter the solver.
public sealed class HoistTrial : MonoBehaviour
{
    public Link rail,carriage,hook;
    public int stage,checks,count;
    public string failure;
    public float[] samples=new float[9000];
    public int[] sections=new int[64];
    public bool complete;

    Link pivot,arm,tip;
    readonly List<float> list=new List<float>();
    void Number(float x){
        if(float.IsNaN(x)||float.IsInfinity(x))throw new InvalidOperationException("nonfinite measurement");
        samples[count++]=x;
    }
    void Flag(bool value){Number(value?1:0);}
    void Point(Vector3 a){Number(a.x);Number(a.y);Number(a.z);}
    void Need(bool value,string message){
        if(!value)throw new InvalidOperationException(message);
        ++checks;
    }
    void Record(Reduced q){
        Number(q.dofCount);
        for(int k=0;k<q.dofCount;k++)Number(q[k]);
    }
    void Snapshot(Link link){
        Number(link.index);Number(link.dofCount);Flag(link.isRoot);Flag(link.IsSleeping());
        Point(link.transform.position);
        var r=link.transform.rotation;Number(r.x);Number(r.y);Number(r.z);Number(r.w);
        Point(link.linearVelocity);Point(link.angularVelocity);
        Record(link.jointPosition);Record(link.jointVelocity);Record(link.jointAcceleration);
        Record(link.jointForce);Record(link.driveForce);
    }
    void Read(int n){
        Need(n==list.Count,"reduced array");
        Number(n);
        for(int i=0;i<n;i++)Number(list[i]);
        list.Clear();
    }
    void Model(Link root){
        var ids=new List<int>();
        int n=root.GetDofStartIndices(ids);
        Need(ids.Count==3&&ids[0]==0,"index table");
        Number(n);foreach(int id in ids)Number(id);
        var j=new ArticulationJacobian();
        int length=root.GetDenseJacobian(ref j);
        Need(j.rows*j.columns==length&&j.columns==n,"Jacobian size");
        Number(j.rows);Number(j.columns);
        for(int r=0;r<j.rows;r++)for(int c=0;c<j.columns;c++)Number(j[r,c]);
        Read(root.GetJointPositions(list));
        Read(root.GetJointVelocities(list));
        Read(root.GetJointAccelerations(list));
        Read(root.GetJointForces(list));
        Read(root.GetDriveForces(list));
        Read(root.GetJointGravityForces(list));
        Read(root.GetJointCoriolisCentrifugalForces(list));
        Read(root.GetJointExternalForces(list,.02f));
        Read(root.GetDriveTargets(list));
        Read(root.GetDriveTargetVelocities(list));
    }
    static void Gain(Link link,float strength,float damping){
        link.SetDriveStiffness(Axis.X,strength);
        link.SetDriveDamping(Axis.X,damping);
        link.SetDriveForceLimit(Axis.X,400);
    }
    void Rail(){
        Physics.simulationMode=SimulationMode.Script;
        Need(rail.immovable&&rail.isRoot&&carriage.index==1&&hook.index==2,"saved links");
        Need(hook.GetComponent<SphereCollider>().attachedArticulationBody==hook,"ownership");
        Need(Physics.Raycast(hook.transform.position-Vector3.forward,Vector3.forward,out var hit,2,1<<19)&&
             hit.articulationBody==hook&&hit.rigidbody==null,"hook query");
        Point(hit.point);Point(hit.normal);Number(hit.distance);
        Point(hook.GetClosestPoint(hook.transform.position+Vector3.up));
        Gain(carriage,240,32);Gain(hook,65,9);
        rail.SetDriveTargets(new List<float>{1.2f,.55f});
        rail.SetDriveTargetVelocities(new List<float>{0,.025f});
        Read(rail.GetDriveTargets(list));Read(rail.GetDriveTargetVelocities(list));
        Model(rail);
    }
    void Operate(int n){
        if(n==9){
            carriage.SetDriveTarget(Axis.X,.1f);hook.SetDriveTarget(Axis.X,-40);
            hook.AddForceAtPosition(new Vector3(-1,0,2),hook.worldCenterOfMass+Vector3.up*.25f,ForceMode.Impulse);
            Point(hook.GetAccumulatedForce(.02f));Point(hook.GetAccumulatedTorque(.02f));
            Read(rail.GetJointExternalForces(list,.02f));
        }
        if(n==16){
            rail.TeleportRoot(new Vector3(.25f,1.375f,2.5f),Quaternion.identity);
            carriage.SetDriveTarget(Axis.X,.825f);
            hook.AddRelativeTorque(Vector3.right*5);
            hook.AddRelativeForce(Vector3.forward);
        }
        for(int i=0;i<4;i++)Physics.Simulate(.02f);
        Snapshot(carriage);Snapshot(hook);
        if(n==9||n==16||n==24)Model(rail);
        if(n==24){
            Need(carriage.jointPosition[0]>.5f,"trolley travelled");
            rail.Sleep();Need(hook.IsSleeping(),"whole rig sleep");
            rail.WakeUp();Need(!hook.IsSleeping(),"whole rig wake");
            rail.gameObject.SetActive(false);
        }
    }
    Link Add(string name,Link parent,Vector3 p){
        var go=new GameObject(name);
        if(!parent)go.SetActive(false);else go.transform.SetParent(parent.transform,false);
        go.transform.localPosition=p;
        var link=go.AddComponent<Link>();
        link.mass=2;link.linearDamping=link.angularDamping=link.jointFriction=0;
        link.centerOfMass=Vector3.zero;link.inertiaTensor=Vector3.one;
        link.inertiaTensorRotation=Quaternion.identity;
        link.anchorRotation=Quaternion.identity;
        return link;
    }
    void Assemble(){
        pivot=Add("Pivot",null,new Vector3(2,2,3));
        arm=Add("Ball",pivot,Vector3.up);
        arm.jointType=ArticulationJointType.SphericalJoint;
        arm.twistLock=arm.swingYLock=arm.swingZLock=ArticulationDofLock.FreeMotion;
        tip=Add("Weight",arm,new Vector3(0,.5f,.25f));
        tip.jointType=ArticulationJointType.FixedJoint;
        pivot.gameObject.SetActive(true);pivot.immovable=false;
        Physics.SyncTransforms();
        Need(arm.dofCount==3&&tip.dofCount==0,"ball joint");
        arm.jointPosition=new Reduced(.05f,.075f,.1f);
        arm.jointVelocity=new Reduced(.1f,-.125f,.2f);
        arm.jointForce=new Reduced(.25f,.5f,.75f);
        pivot.linearVelocity=new Vector3(.1f,0,.2f);
        pivot.angularVelocity=new Vector3(.2f,.1f,0);
        Model(pivot);
    }
    void Travel(int n){
        if(n==30){
            tip.AddForce(new Vector3(.25f,.5f,.75f),ForceMode.VelocityChange);
            arm.AddTorque(new Vector3(0,-.1f,.25f),ForceMode.Acceleration);
            Point(arm.GetAccumulatedTorque(.02f));
            Point(tip.GetAccumulatedForce(.02f));
        }
        for(int i=0;i<4;i++)Physics.Simulate(.02f);
        Snapshot(arm);Snapshot(tip);
        Point(arm.GetPointVelocity(arm.worldCenterOfMass+Vector3.right));
        Point(tip.GetRelativePointVelocity(new Vector3(.1f,.2f,.3f)));
        if(n==30||n==36)Model(pivot);
        if(n==36){
            tip.enabled=false;Physics.SyncTransforms();
            Need(tip.index==-1&&arm.index==1,"detach");
            tip.enabled=true;Physics.SyncTransforms();
            Need(tip.index==2,"rejoin");
            Snapshot(tip);
        }
    }
    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            if(stage==0)Rail();
            else if(stage<=24)Operate(stage);
            else if(stage==25)Assemble();
            else Travel(stage);
            sections[stage]=count;
            if(++stage==37)complete=true;
        }catch(Exception ex){
            failure="step "+stage+" after "+count+" measurements "+ex.Message;
        }
    }
}
#endif
