using System;
using UnityEngine;

// Eight combinations of automatic mass properties and body mode.
// Keep the same body through transitions to distinguish a delayed update
// from a write that never takes effect.
public sealed class MassTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[4096];
    void Check(bool ok){if(!ok)throw new Exception("Mass state "+checks);checks++;}
    void Record(float v){samples[count++]=v;}
    void Vector(Vector3 p){Record(p.x);Record(p.y);Record(p.z);}
    void Read(Rigidbody b){
        Vector(b.centerOfMass);
        Vector(b.worldCenterOfMass);
        Vector(b.inertiaTensor);
        Vector(b.inertiaTensorRotation*Vector3.up);
        Record(b.mass);
        Record(b.automaticCenterOfMass?1:0);Record(b.automaticInertiaTensor?1:0);
        Record(b.isKinematic?1:0);
        Check(Vector3.Distance(b.worldCenterOfMass,b.position+b.rotation*b.centerOfMass)<.0001f);
    }
    void Start(){
        try{
            for(int n=0;n<8;n++){
                var go=new GameObject("Mass body");
                go.transform.position=new Vector3(n*3,.4f,1.3f);
                go.transform.rotation=Quaternion.Euler(12,24,-15);
                var box=go.AddComponent<BoxCollider>();
                box.center=Vector3.right*.1f;
                var b=go.AddComponent<Rigidbody>();
                b.useGravity=false;
                Physics.SyncTransforms();
                Read(b);
                b.isKinematic=(n&4)!=0;
                if((n&1)!=0)b.automaticCenterOfMass=false;
                if((n&2)!=0)b.automaticInertiaTensor=false;
                Read(b);
                b.centerOfMass=Vector3.right*.42f;Read(b);
                b.centerOfMass=Vector3.right*.5f;Read(b);
                b.mass=3;Read(b);
                Check(!b.automaticCenterOfMass);
                b.isKinematic=false;Read(b);
                Check(Mathf.Abs(b.centerOfMass.x-.5f)<.0001f);
                b.ResetInertiaTensor();Read(b);
                b.ResetCenterOfMass();Read(b);
                b.inertiaTensorRotation=Quaternion.Euler(15,20,30);Read(b);
                b.inertiaTensor=new Vector3(4,5,6);Read(b);
                b.centerOfMass=new Vector3(.14f,.05f,.065f);Read(b);
                b.isKinematic=true;
                b.ResetCenterOfMass();b.ResetInertiaTensor();Read(b);
                b.isKinematic=false;Read(b);
                Check(b.automaticCenterOfMass&&b.automaticInertiaTensor);
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
