using System;
using UnityEngine;

// Resolve an asymmetric angular limit with either swing axis locked.
// Measure both the first approach and subsequent rebounds. A single
// resting pose cannot distinguish an early contact from a late one.
public sealed class SwingTrial : MonoBehaviour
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
    void Run(bool character,int mode,int test)
    {
        var root=new GameObject("Anchor");
        var link=new GameObject("Link");
        try{
            var fixedBody=root.AddComponent<Rigidbody>();
            fixedBody.isKinematic=true;
            link.AddComponent<BoxCollider>().size=new Vector3(.16f,.22f,.13f);
            var body=link.AddComponent<Rigidbody>();
            body.useGravity=false;
            body.maxAngularVelocity=60;
            float reach=test==0?40:test==1?24:test==4?40:test==5?15:8;
            var limit=new SoftJointLimit{limit=reach,bounciness=test==2||test==4||test==5?.6f:0,contactDistance=test==3?3:test==5?8:0};
            var a=mode==1||mode==3?new SoftJointLimit():limit;
            var b=mode==0||mode==3?new SoftJointLimit():limit;
            if(character){
                var joint=link.AddComponent<CharacterJoint>();
                if(test==4){
                    joint.swing2Limit=b;
                    joint.swing1Limit=a;
                }else{
                    joint.swing1Limit=a;
                    joint.swing2Limit=b;
                }
                if(mode==3){
                    var lower=limit;lower.limit=-reach;
                    joint.lowTwistLimit=lower;
                    joint.highTwistLimit=limit;
                }
                joint.connectedBody=fixedBody;
                Check(joint.swing1Limit.limit==a.limit&&joint.swing2Limit.limit==b.limit,"Character limits");
            }else{
                var joint=link.AddComponent<ConfigurableJoint>();
                joint.xMotion=joint.yMotion=joint.zMotion=ConfigurableJointMotion.Locked;
                joint.angularXMotion=mode==3?ConfigurableJointMotion.Limited:ConfigurableJointMotion.Locked;
                if(mode==3){
                    var lower=limit;lower.limit=-reach;
                    joint.lowAngularXLimit=lower;
                    joint.highAngularXLimit=limit;
                }
                joint.angularYMotion=mode==1||mode==3?ConfigurableJointMotion.Locked:ConfigurableJointMotion.Limited;
                joint.angularZMotion=mode==0||mode==3?ConfigurableJointMotion.Locked:ConfigurableJointMotion.Limited;
                if(test==4){
                    joint.angularZLimit=b;
                    joint.angularYLimit=a;
                }else{
                    joint.angularYLimit=a;
                    joint.angularZLimit=b;
                }
                joint.connectedBody=fixedBody;
                Check(joint.angularYLimit.limit==a.limit&&joint.angularZLimit.limit==b.limit,"D6 limits");
            }
            Physics.SyncTransforms();
            Vector3 spin=mode==3?Vector3.right:mode==0?Vector3.up:mode==1?Vector3.forward:new Vector3(0,.6f,.8f);
            body.angularVelocity=(test==0?3.3f:test==1?-9.6f:test==2?1.4f:test==4?3.3f:test==5?-1.6f:-.9f)*spin;
            for(int i=0;i<18;i++){
                Physics.Simulate(.02f);
                if(i==0||i==2||i==4||i==8||i==10||i==11||i==13||i==17){
                    Check(body.position.sqrMagnitude<1e-4f,"Anchor escaped");
                    Record(body.rotation*Vector3.right);
                    Record(body.angularVelocity);
                }
            }
        }finally{
            DestroyImmediate(link);
            DestroyImmediate(root);
        }
    }
    void Start()
    {
        var old=Physics.simulationMode;
        try{
            Physics.simulationMode=SimulationMode.Script;
            for(int kind=0;kind<2;kind++)
                for(int mode=0;mode<4;mode++)
                    for(int test=0;test<6;test++)Run(kind==0,mode,test);
            complete=true;
        }catch(Exception e){failure=e.Message;}
        finally{Physics.simulationMode=old;}
    }
}
