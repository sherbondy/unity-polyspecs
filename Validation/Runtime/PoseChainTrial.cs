using System;
using UnityEngine;

// Run every sign combination on two successive non-uniform scales.
// Compare the world quaternion axes with direction conversion. Parent
// reflections can change a direction even though its length is preserved.
public sealed class PoseChainTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[64*108];
    Transform link,tip;
    int phase;

    void V(Vector3 p)
    {
        samples[count++]=p.x;samples[count++]=p.y;samples[count++]=p.z;
    }
    void Q(Quaternion q)
    {
        samples[count++]=q.x;samples[count++]=q.y;samples[count++]=q.z;samples[count++]=q.w;
    }
    void Check(bool value)
    {
        if(!value)throw new Exception("Pose mismatch at "+count);
        ++checks;
    }

    static Vector3 Scale(int mask)=>new Vector3(
        (mask&1)==0?1.25f:-1.25f,(mask&2)==0?.75f:-.75f,(mask&4)==0?1.5f:-1.5f);
    static void Clear(Transform a,Transform b,Transform c)
    {
        a.hasChanged=false;b.hasChanged=false;c.hasChanged=false;
    }
    void Read(Transform a,Transform b,Transform c)
    {
        samples[count++]=(a.hasChanged?1:0)+(b.hasChanged?2:0)+(c.hasChanged?4:0);
    }

    void Measure(int i)
    {
        var root=transform;
        root.localPosition=new Vector3(1f,-.5f,.25f);
        link.localPosition=new Vector3(.25f,-.5f,.125f);
        tip.localPosition=new Vector3(.15f,.25f,.125f);
        root.localScale=Scale(i);
        link.localScale=Scale(i>>3);
        tip.localScale=Scale(i^(i>>3));
        root.localRotation=Quaternion.Euler(22f,85f,10f);
        link.localRotation=Quaternion.AngleAxis(37f,new Vector3(.25f,-.5f,.75f));
        tip.localRotation=Quaternion.Euler(new Vector3(11,-18,3));
        var d=new Vector3(.3f,-.25f,.5f);
        // 0..33. Exercise both overloads (three floats and a vector).
        Q(link.rotation);Q(tip.rotation);
        V(link.forward);V(link.TransformDirection(Vector3.forward));
        V(tip.up);V(tip.right);V(tip.forward);
        V(tip.TransformDirection(d.x,d.y,d.z));V(tip.InverseTransformDirection(d));
        V(tip.position);
        samples[count++]=tip.forward.sqrMagnitude;
        samples[count++]=tip.TransformDirection(d).magnitude;
        // 34..51. Points, displacements and directions obey different rules.
        V(tip.TransformPoint(d));V(tip.TransformVector(d.x,d.y,d.z));
        V(tip.InverseTransformPoint(d.x,d.y,d.z));V(tip.InverseTransformVector(d));
        var p=tip.InverseTransformPoint(tip.TransformPoint(d));
        var dir=tip.InverseTransformDirection(tip.TransformDirection(d));
        V(p);V(dir);
        Check(Vector3.Distance(p,d)<.00001f);
        Check(Vector3.Distance(dir,d)<.00001f);
        // 52..79. Both paired and individual world-space writes.
        var turn=Quaternion.Euler(-38f,12f,93f);
        tip.SetPositionAndRotation(d,turn);
        V(tip.localPosition);Q(tip.localRotation);
        V(tip.position);Q(tip.rotation);
        Check(Vector3.Distance(d,tip.position)<.00001f);
        link.position=d;
        link.rotation=turn;
        V(link.localPosition);Q(link.localRotation);
        V(link.position);Q(link.rotation);
        Check(Vector3.Distance(d,link.position)<.00001f);
        // 80..97. Independent inputs and mutating reference parameters.
        var a=tip.forward;
        var b=link.right;
        var c=Vector3.Cross(a,b);
        Vector3.OrthoNormalize(ref a,ref b,ref c);
        V(a);V(b);V(c);
        Q(Quaternion.Inverse(Quaternion.Normalize(tip.rotation)));
        V(Vector3.Lerp(a,b,.35f).normalized);
        samples[count++]=Vector3.Dot(a,b);
        samples[count++]=Vector3.Distance(a,b);
        Check(Mathf.Abs(Vector3.Dot(a,b))<.00001f);
        // 98..107. Each mask encodes the three flags in hierarchy order.
        Clear(root,link,tip);Read(root,link,tip);
        root.localPosition=root.localPosition;Read(root,link,tip);
        Clear(root,link,tip);link.localRotation=link.localRotation;Read(root,link,tip);
        Clear(root,link,tip);tip.localScale=tip.localScale;Read(root,link,tip);
        Clear(root,link,tip);root.position=root.position;Read(root,link,tip);
        Clear(root,link,tip);link.rotation=link.rotation;Read(root,link,tip);
        Clear(root,link,tip);tip.SetPositionAndRotation(tip.position,tip.rotation);Read(root,link,tip);
        Clear(root,link,tip);root.hasChanged=true;Read(root,link,tip);
        Clear(root,link,tip);link.localPosition=Vector3.one;link.localPosition=Vector3.zero;Read(root,link,tip);
        Clear(root,link,tip);tip.hasChanged=true;Read(root,link,tip);
        Check(count==(i+1)*108);
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            if(phase==0){
                link=new GameObject("Link").transform;
                tip=new GameObject("Tip").transform;
                link.SetParent(transform,false);
                tip.SetParent(link,false);
            }
            int stop=phase+8;
            while(phase<stop)Measure(phase++);
            complete=phase==64;
        }catch(Exception e){failure=e.Message;}
    }
}
