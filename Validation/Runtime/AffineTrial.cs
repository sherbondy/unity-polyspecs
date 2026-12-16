using System;
using UnityEngine;

// Build the floating-point inputs once in Unity. In particular, the arc
// chosen by Lerp and Slerp must use the same two input quaternions.
public sealed class AffineTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[5120];
    public float[] inputs;

    public static float[] Cases()
    {
        var rng=new System.Random(2059);
        float Scalar()=>(float)rng.NextDouble()*2-1;
        Vector3 Axis()=>new Vector3(Scalar(),Scalar(),Scalar());
        var data=new float[48*15];
        int n=0;
        void V(Vector3 p){data[n++]=p.x;data[n++]=p.y;data[n++]=p.z;}
        void Q(Quaternion q){data[n++]=q.x;data[n++]=q.y;data[n++]=q.z;data[n++]=q.w;}
        for(int i=0;i<48;i++){
            var a=Axis();
            var b=Axis();
            if(i%3==0)b=-a+b*.00007f;
            if(i%3==1)b=a+b*.0017f;
            var angle=Scalar()*178;
            V(a);V(b);data[n++]=angle;
            Q(Quaternion.AngleAxis(angle,a));
            Q(Quaternion.FromToRotation(a,b));
        }
        return data;
    }
    void Check(bool ok)
    {
        if(!ok)throw new Exception("Invalid transform");
        ++checks;
    }
    void Record(Vector3 p)
    {
        samples[count++]=p.x;samples[count++]=p.y;samples[count++]=p.z;
    }
    void Record(Quaternion q)
    {
        samples[count++]=q.x;samples[count++]=q.y;samples[count++]=q.z;samples[count++]=q.w;
    }
    Quaternion Read(int k)=>new Quaternion(inputs[k],inputs[k+1],inputs[k+2],inputs[k+3]);
    Vector3 V(int k)=>new Vector3(inputs[k],inputs[k+1],inputs[k+2]);

    void Start()
    {
        try{
            var root=new GameObject("Origin").transform;
            var link=new GameObject("Link").transform;
            var tip=new GameObject("Tip").transform;
            link.SetParent(root,false);
            tip.SetParent(link,false);
            for(int i=0;i<48;i++){
                int j=i*15;
                var a=V(j);
                var b=V(j+3);
                var angle=inputs[j+6];
                var x=Read(j+7);
                var y=Read(j+11);
                var q=new Quaternion(b.x,b.y,b.z,.27f);
                Record(Quaternion.AngleAxis(angle,a));
                Record(Quaternion.FromToRotation(a,b));
                Record(Quaternion.LookRotation(a,b));
                Record(Quaternion.Lerp(x,y,.35f));
                Record(Quaternion.Slerp(x,y,.35f));
                Record(Quaternion.Normalize(q));
                Record(x*y);Record(x*b);
                root.localScale=new Vector3(1.2f+a.x,1.25f+b.y,1.35f+a.z);
                link.localScale=new Vector3(1.2f+b.x,1.25f+a.y,1.35f+b.z);
                root.localPosition=b;
                link.localPosition=a;
                tip.localPosition=a-b;
                root.localRotation=q;
                link.localRotation=x;
                tip.localRotation=y;
                Record(root.rotation);Record(link.rotation);
                Record(tip.position);Record(tip.rotation);
                var pt=link.TransformPoint(a-b);
                Record(pt);Record(link.TransformVector(a));Record(link.TransformDirection(a));
                Record(link.InverseTransformPoint(b));
                Record(link.InverseTransformVector(a));Record(link.InverseTransformDirection(a));
                Check(Vector3.Distance(tip.position,pt)<1e-5f);
                Check(Vector3.Distance(link.InverseTransformPoint(pt),a-b)<.00002f);
                tip.SetPositionAndRotation(b,x);
                Record(tip.localPosition);Record(tip.localRotation);
                Record(tip.position);Record(tip.rotation);
                Check(Vector3.Distance(tip.position,b)<.00001f);

                float step=angle/120f;
                Record(Vector3.Slerp(a,b,step));
                Record(Vector3.SlerpUnclamped(a,b,step));
                Record(Vector3.RotateTowards(a,b,step,.0017f));
                Record(Vector3.Project(a,b));
                Record(Vector3.ProjectOnPlane(a,b));
                var normal=a;
                var tangent=b;
                var binormal=new Vector3(b.z,a.x,b.y);
                Vector3.OrthoNormalize(ref normal,ref tangent,ref binormal);
                Record(normal);Record(tangent);Record(binormal);
                Check(Mathf.Abs(normal.magnitude-1)<.00001f);
                Check(Mathf.Abs(tangent.magnitude-1)<.00001f && Mathf.Abs(binormal.magnitude-1)<.00001f);
            }
            Destroy(root.gameObject);
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
