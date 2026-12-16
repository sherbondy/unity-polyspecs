using System;
using UnityEngine;
using UnityEngine.SceneManagement;

// Same authored surface set as the ray suite. Exercise finite sweeps through
// the scene, static array and nonalloc APIs, including reflected meshes.
public sealed class SweepTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4608];

    void Check(bool ok,string label)
    {
        if(!ok)throw new Exception(label);
        ++checks;
    }
    void Add(float x){samples[count++]=x;}
    void Record(Vector3 v){Add(v.x);Add(v.y);Add(v.z);}
    void Start()
    {
        bool backfaces=Physics.queriesHitBackfaces;
        try{
            Physics.SyncTransforms();
            var scene=gameObject.scene.GetPhysicsScene();
            var buffer=new RaycastHit[4];
            for(int group=0;group<7;group++){
                int mask=1<<(21+group);
                var owner=transform.GetChild(group).GetComponent<Collider>();
                for(int kind=0;kind<3;kind++){
                    for(int i=0;i<12;i++){
                        float x=i==11?8:(i%4-1.5f)*.78f;
                        float z=i==11?8:(i/4-1)*1.07f;
                        var start=new Vector3(x,5,z);
                        var end=start+new Vector3(.35f,.04f,-.27f);
                        var dir=new Vector3(.12f-i*.014f,-1.65f,-.09f).normalized;
                        var extents=new Vector3(.15f,.22f,.13f);
                        var rot=Quaternion.Euler(22,13+i*3,9);
                        const float radius=.18f;
                        Physics.queriesHitBackfaces=(i&1)==1;
                        RaycastHit hit;
                        RaycastHit[] all;
                        int found;
                        bool any;
                        if(kind==0){
                            any=scene.SphereCast(start,radius,dir,out hit,10,mask);
                            all=Physics.SphereCastAll(start,radius,dir,10,mask);
                            found=Physics.SphereCastNonAlloc(start,radius,dir,buffer,10,mask);
                        }else if(kind==1){
                            any=scene.CapsuleCast(start,end,radius,dir,out hit,10,mask);
                            all=Physics.CapsuleCastAll(start,end,radius,dir,10,mask);
                            found=Physics.CapsuleCastNonAlloc(start,end,radius,dir,buffer,10,mask);
                        }else{
                            any=scene.BoxCast(start,extents,dir,out hit,rot,10,mask);
                            all=Physics.BoxCastAll(start,extents,dir,rot,10,mask);
                            found=Physics.BoxCastNonAlloc(start,extents,dir,buffer,rot,10,mask);
                        }
                        Check(found==all.Length&&found==(any?1:0),"Inconsistent query count");
                        Check(!any||(hit.collider==owner&&all[0].collider==owner&&buffer[0].collider==owner),"Wrong owner");
                        Check(!any||(Mathf.Abs(hit.distance-all[0].distance)<1e-4f&&Mathf.Abs(hit.distance-buffer[0].distance)<1e-4f),"Inconsistent distance");
                        Add(found);
                        if(!any){for(int k=0;k<15;k++)Add(0);continue;}
                        Record(hit.point);Record(hit.normal);Add(hit.distance);Add(hit.triangleIndex);
                        Record(hit.barycentricCoordinate);
                        Add(hit.textureCoord.x);Add(hit.textureCoord.y);Add(hit.textureCoord2.x);Add(hit.textureCoord2.y);
                    }
                }
            }
            complete=true;
        }catch(Exception ex){failure=ex.Message;}
        finally{Physics.queriesHitBackfaces=backfaces;}
    }
}
