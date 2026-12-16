using System;
using UnityEngine;

// Rigid, mirrored, sheared and partially collapsed hierarchies. All the
// transforms and collider centers are written through public runtime APIs.
public sealed class ScaleTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[5120];

    void Record(Vector3 p){samples[count++]=p.x;samples[count++]=p.y;samples[count++]=p.z;}
    void Record(Quaternion r){Record(new Vector3(r.x,r.y,r.z));samples[count++]=r.w;}
    void Record(Matrix4x4 m){for(int k=0;k<4;k++)Record((Vector3)m.GetColumn(k));}
    void Check(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void BoundsOf(Collider c,Vector3 center)
    {
        Bounds b=c.bounds;
        Check((center-b.center).magnitude<.0001f,"Center "+c.name);
        Check(b.size.sqrMagnitude>0,"Bounds "+c.name);
        Record(b.center);Record(b.size);
    }

    void Start()
    {
        try{
            var chain=new Transform[4];
            chain[0]=transform;
            for(int i=1;i<4;i++){
                chain[i]=new GameObject("Child"+i).transform;
                chain[i].SetParent(chain[i-1],false);
            }
            var tip=chain[3];
            var ball=tip.gameObject.AddComponent<SphereCollider>();
            var box=tip.gameObject.AddComponent<BoxCollider>();
            var cap=tip.gameObject.AddComponent<CapsuleCollider>();
            ball.radius=.41f;
            box.size=new Vector3(.8f,.65f,1.1f);
            cap.radius=.24f;cap.height=1.9f;
            var center=new Vector3(.29f,-.11f,.32f);
            ball.center=box.center=cap.center=center;
            for(int i=0;i<48;i++){
                for(int k=0;k<4;k++){
                    var t=chain[k];
                    t.localRotation=Quaternion.Euler(i*11+7*k,16*i-k*35,k*81-17*i);
                    t.localPosition=new Vector3(i*.047f,k*.275f,-k*.127f);
                    t.localScale=new Vector3((i%2==0||k!=1?1:-1)*(.85f+.08f*(i%7)),
                        (i%3==0&&k==2?-1:1)*(.7f+.14f*k),.95f+.08f*(i%4));
                }
                cap.direction=i%3;
                Physics.SyncTransforms();
                var m=tip.localToWorldMatrix;
                Record(tip.lossyScale);Record(tip.rotation);Record(tip.position);
                Record(m);Record(tip.worldToLocalMatrix);Record(m.lossyScale);Record(m.rotation);
                var pt=tip.TransformPoint(center);
                Check((m.MultiplyPoint3x4(center)-pt).magnitude<.0001f,"World");
                Check((tip.worldToLocalMatrix.MultiplyPoint3x4(pt)-center).magnitude<.0001f,"Local");
                BoundsOf(ball,pt);BoundsOf(box,pt);BoundsOf(cap,pt);
            }
            ball.enabled=box.enabled=cap.enabled=false;
            for(int i=0;i<12;i++){
                var t=chain[i%4];
                t.localScale=new Vector3(0,1.1f,.85f);
                Record(tip.localToWorldMatrix);Record(tip.worldToLocalMatrix);Record(tip.lossyScale);
                t.localScale=Vector3.one;
            }
            complete=true;
        }catch(Exception ex){failure=ex.Message;}
    }
}
