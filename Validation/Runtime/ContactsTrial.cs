using System;
using UnityEngine;

// Rotate and translate a platform under bodies with and without locked
// axes. A persisted friction anchor changes their trajectories differently.
public sealed class ContactsTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    void Check(bool ok,string message)
    {
        if(!ok)throw new Exception(message);
        ++checks;
    }
    void Record(Vector3 point)
    {
        samples[count++]=point.x;
        samples[count++]=point.y;
        samples[count++]=point.z;
    }
    void Run(int test,int shape,int locks)
    {
        var a=new GameObject("Body");
        var b=new GameObject("Platform");
        try{
            if(shape==0){
                var cap=a.AddComponent<CapsuleCollider>();cap.radius=.3f;cap.height=1.8f;cap.center=new Vector3(0,.9f,0);
            }else if(shape==1){
                var box=a.AddComponent<BoxCollider>();box.size=new Vector3(.6f,1.8f,.6f);box.center=new Vector3(0,.9f,0);
            }else{
                var ball=a.AddComponent<SphereCollider>();ball.radius=.3f;ball.center=new Vector3(0,.3f,0);
            }
            var tilt=test==0?Quaternion.AngleAxis(12,new Vector3(1,0,2)):Quaternion.identity;
            a.transform.rotation=tilt;
            var rb=a.AddComponent<Rigidbody>();
            rb.constraints=(RigidbodyConstraints)locks;
            b.transform.position=tilt*new Vector3(0,-.1f,0);
            b.transform.rotation=tilt;
            b.AddComponent<BoxCollider>().size=new Vector3(2,.2f,2);
            Rigidbody platform=null;
            if(test>0){platform=b.AddComponent<Rigidbody>();platform.isKinematic=true;}
            var step=Quaternion.AngleAxis(.6f,new Vector3(.312f,.982f,.512f).normalized);
            Physics.SyncTransforms();
            rb.linearVelocity=new Vector3(.03f,0,.016f);
            for(int i=0;i<30;i++){
                if(test==1)platform.MovePosition(new Vector3(.0003f*i,-.1f,.0004f*i));
                if(test==2)platform.MoveRotation(step*platform.rotation);
                Physics.Simulate(.02f);
                if(i==0||i==1||i==14||i==29){
                    Check(rb.position.sqrMagnitude<4,"Escaped platform");
                    Record(rb.position);
                    Record(rb.linearVelocity);
                }
            }
        }finally{DestroyImmediate(a);DestroyImmediate(b);}
    }
    void Start()
    {
        var mode=Physics.simulationMode;
        var reuse=Physics.reuseCollisionCallbacks;
        var enabledCallbacks=Physics.invokeCollisionCallbacks;
        var improved=Physics.improvedPatchFriction;
        try{
            var backend=Physics.GetCurrentIntegrationInfo();
            Check(backend.name=="PhysX"&&backend.id!=0&&!backend.isFallback&&backend.description.Length>0,"Backend");
            Physics.simulationMode=SimulationMode.Script;
            Physics.reuseCollisionCallbacks=!reuse;
            Physics.invokeCollisionCallbacks=!enabledCallbacks;
            Physics.improvedPatchFriction=!improved;
            Check(Physics.reuseCollisionCallbacks!=reuse&&Physics.invokeCollisionCallbacks!=enabledCallbacks&&
                  Physics.improvedPatchFriction!=improved,"Settings");
            Physics.improvedPatchFriction=false;
            foreach(int locks in new[]{0,112,16,80,2}){
                for(int i=0;i<3;i++)for(int shape=0;shape<3;shape++)Run(i,shape,locks);
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
        finally{
            Physics.improvedPatchFriction=improved;
            Physics.invokeCollisionCallbacks=enabledCallbacks;
            Physics.reuseCollisionCallbacks=reuse;
            Physics.simulationMode=mode;
        }
    }
}
