using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class RivetTrial : MonoBehaviour
{

    public int count, stage, checks;
    public int[] sections = new int[16];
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

    SimulationMode2D original;
    readonly ContactPoint2D[] rows=new ContactPoint2D[8];

    void Start()
    {
        original=Physics2D.simulationMode;
        Physics2D.simulationMode=SimulationMode2D.Script;
    }

    Collider2D Piece(bool upper,bool round,int mode)
    {
        var node=new GameObject(upper?"Slider":"Base");
        node.layer=upper?10:11;
        node.transform.position=upper?new Vector3(0,.98f,-1):new Vector3(0,0,1);
        if(mode>=0){
            var body=node.AddComponent<Rigidbody2D>();
            body.bodyType=(RigidbodyType2D)mode;
            body.gravityScale=0;
            body.sleepMode=RigidbodySleepMode2D.NeverSleep;
        }
        if(round)return node.AddComponent<CircleCollider2D>();
        return node.AddComponent<BoxCollider2D>();
    }

    void Record(Collider2D a,Collider2D b,ContactFilter2D rule)
    {
        int count=Physics2D.GetContacts(a,b,rule,rows);
        Note(count);
        Note(count>0?rows[0].normal.y:0f);
        Note(count>0 && rows[0].collider==b && rows[0].otherCollider==a);
        Note(a.GetContacts(rule,rows));
        Note(Physics2D.IsTouching(a,b,rule));
    }

    void Pair(bool topRound,bool baseRound,int topType,int baseType,bool reverse)
    {
        Collider2D a,b;
        if(reverse){
            b=Piece(false,baseRound,baseType);
            a=Piece(true,topRound,topType);
        }else{
            a=Piece(true,topRound,topType);
            b=Piece(false,baseRound,baseType);
        }
        Physics2D.SyncTransforms();
        Check(Physics2D.Simulate(.02f),"Physics step");
        Check(Physics2D.IsTouching(a,b),"Expected manifold");
        var rule=ContactFilter2D.noFilter;
        Record(a,b,rule);Record(b,a,rule);
        for(int i=0;i<2;i++){
            rule=ContactFilter2D.noFilter;
            rule.SetLayerMask(1<<(10+i));
            Record(a,b,rule);Record(b,a,rule);
            rule=ContactFilter2D.noFilter;
            rule.SetDepth(i==0?-2f:0f,i==0?0f:2f);
            Record(a,b,rule);Record(b,a,rule);
            rule=ContactFilter2D.noFilter;
            rule.SetNormalAngle(i==0?80:260,i==0?100:280);
            Record(a,b,rule);Record(b,a,rule);
        }
        a.gameObject.SetActive(false);
        b.gameObject.SetActive(false);
    }

    void Update()
    {
        if(complete)return;
        foreach(int mode in new[]{-1,2,1,0}){
            for(int i=0;i<4;i++){
                for(int j=0;j<2;j++)Pair((i&1)!=0,(i&2)!=0,0,mode,j!=0);
                End();
            }
        }
        Physics2D.simulationMode=original;
        complete=true;
    }
}
