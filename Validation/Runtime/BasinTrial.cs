using UnityEngine;

// Retained managed-array overloads in Unity 6.7. Exercise each arity as a
// real C# call so missing bindings or a shifted mask cannot pass unnoticed.
public sealed class BasinTrial : MonoBehaviour
{
    public int count,used;
    public int[] rows=new int[256];
    public float[] distances=new float[256];
    public Collider2D marker;
    public int tail,errors;

    void Keep(int n,Collider2D[] slots)
    {
        count++;
        rows[used++]=n;
        for(int j=0;j<n;j++)rows[used++]=slots[j].gameObject.layer;
        if(slots.Length>n&&slots[n]==marker)tail++;
    }
    void Keep(int n,RaycastHit2D[] slots)
    {
        count++;
        rows[used++]=n;
        for(int j=0;j<n;j++){
            distances[used]=slots[j].distance;
            rows[used++]=slots[j].collider.gameObject.layer;
        }
    }

#pragma warning disable CS0618
    public void Start()
    {
        var center=Vector2.zero;
        var size=new Vector2(.22f,.28f);
        var right=Vector2.right;
        var from=new Vector2(-3,0);
        var to=new Vector2(3,0);
        var ray=new Ray(new Vector3(0,0,-2),Vector3.forward);
        const int mask=(1<<31)|(1<<2);
        var placed=new Collider2D[6];
        var hits=new RaycastHit2D[6];

        Keep(Physics2D.RaycastNonAlloc(from,right,hits),hits);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,3.5f),hits);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,3.5f,mask),hits);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,3.5f,mask,0f),hits);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,3.5f,mask,0f,.6f),hits);

        Keep(Physics2D.GetRayIntersectionNonAlloc(ray,hits),hits);
        Keep(Physics2D.GetRayIntersectionNonAlloc(ray,hits,3.5f),hits);
        Keep(Physics2D.GetRayIntersectionNonAlloc(ray,hits,3.5f,mask),hits);

        Keep(Physics2D.LinecastNonAlloc(from,to,hits),hits);
        Keep(Physics2D.LinecastNonAlloc(from,to,hits,mask),hits);
        Keep(Physics2D.LinecastNonAlloc(from,to,hits,mask,0f),hits);
        Keep(Physics2D.LinecastNonAlloc(from,to,hits,mask,0f,.6f),hits);

        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits),hits);
        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits,3.5f),hits);
        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits,3.5f,mask),hits);
        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits,3.5f,mask,0f),hits);
        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits,3.5f,mask,0f,.6f),hits);

        Keep(Physics2D.BoxCastNonAlloc(from,size,0,right,hits),hits);
        Keep(Physics2D.BoxCastNonAlloc(from,size,0,right,hits,3.5f),hits);
        Keep(Physics2D.BoxCastNonAlloc(from,size,0,right,hits,3.5f,mask),hits);
        Keep(Physics2D.BoxCastNonAlloc(from,size,0,right,hits,3.5f,mask,0f),hits);
        Keep(Physics2D.BoxCastNonAlloc(from,size,0,right,hits,3.5f,mask,0f,.6f),hits);

        Keep(Physics2D.CapsuleCastNonAlloc(from,size,CapsuleDirection2D.Vertical,0,right,hits),hits);
        Keep(Physics2D.CapsuleCastNonAlloc(from,size,CapsuleDirection2D.Vertical,0,right,hits,3.5f),hits);
        Keep(Physics2D.CapsuleCastNonAlloc(from,size,CapsuleDirection2D.Vertical,0,right,hits,3.5f,mask),hits);
        Keep(Physics2D.CapsuleCastNonAlloc(from,size,CapsuleDirection2D.Vertical,0,right,hits,3.5f,mask,0f),hits);
        Keep(Physics2D.CapsuleCastNonAlloc(from,size,CapsuleDirection2D.Vertical,0,right,hits,3.5f,mask,0f,.6f),hits);

        Keep(Physics2D.OverlapPointNonAlloc(center,placed),placed);
        Keep(Physics2D.OverlapPointNonAlloc(center,placed,mask),placed);
        Keep(Physics2D.OverlapPointNonAlloc(center,placed,mask,0f),placed);
        Keep(Physics2D.OverlapPointNonAlloc(center,placed,mask,0f,.6f),placed);

        Keep(Physics2D.OverlapCircleNonAlloc(center,.12f,placed),placed);
        Keep(Physics2D.OverlapCircleNonAlloc(center,.12f,placed,mask),placed);
        Keep(Physics2D.OverlapCircleNonAlloc(center,.12f,placed,mask,0f),placed);
        Keep(Physics2D.OverlapCircleNonAlloc(center,.12f,placed,mask,0f,.6f),placed);

        Keep(Physics2D.OverlapBoxNonAlloc(center,size,-10,placed),placed);
        Keep(Physics2D.OverlapBoxNonAlloc(center,size,-10,placed,mask),placed);
        Keep(Physics2D.OverlapBoxNonAlloc(center,size,-10,placed,mask,0f),placed);
        Keep(Physics2D.OverlapBoxNonAlloc(center,size,-10,placed,mask,0f,.6f),placed);

        Keep(Physics2D.OverlapAreaNonAlloc(-size,size,placed),placed);
        Keep(Physics2D.OverlapAreaNonAlloc(-size,size,placed,mask),placed);
        Keep(Physics2D.OverlapAreaNonAlloc(-size,size,placed,mask,0f),placed);
        Keep(Physics2D.OverlapAreaNonAlloc(-size,size,placed,mask,0f,.6f),placed);

        Keep(Physics2D.OverlapCapsuleNonAlloc(center,size,CapsuleDirection2D.Horizontal,90,placed),placed);
        Keep(Physics2D.OverlapCapsuleNonAlloc(center,size,CapsuleDirection2D.Horizontal,90,placed,mask),placed);
        Keep(Physics2D.OverlapCapsuleNonAlloc(center,size,CapsuleDirection2D.Horizontal,90,placed,mask,0f),placed);
        Keep(Physics2D.OverlapCapsuleNonAlloc(center,size,CapsuleDirection2D.Horizontal,90,placed,mask,0f,.6f),placed);

        // Empty overlap slots, a partial result set, a miss that must leave the
        // caller's slot alone, and a high bit used as the only layer.
        var empty=new Collider2D[0];
        Keep(Physics2D.OverlapPointNonAlloc(center,empty),empty);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,2f,0),hits);
        var one=new Collider2D[1];
        Keep(Physics2D.OverlapPointNonAlloc(center,one),one);
        var first=new RaycastHit2D[1];
        Keep(Physics2D.RaycastNonAlloc(from,right,first),first);
        placed[0]=marker;placed[1]=marker;
        Keep(Physics2D.OverlapPointNonAlloc(to,placed),placed);
        Keep(Physics2D.OverlapPointNonAlloc(center,placed,1<<31),placed);
        Keep(Physics2D.RaycastNonAlloc(from,right,hits,.5f,-1),hits);
        bool previous=Physics2D.queriesHitTriggers;
        Physics2D.queriesHitTriggers=false;
        Keep(Physics2D.OverlapPointNonAlloc(center,placed,-1),placed);
        Keep(Physics2D.CircleCastNonAlloc(from,.12f,right,hits,5,-1),hits);
        Physics2D.queriesHitTriggers=previous;
        try{Physics2D.OverlapPointNonAlloc(center,null);}
        catch(System.ArgumentNullException){errors|=1;}
        try{Physics2D.RaycastNonAlloc(from,right,null);}
        catch(System.ArgumentNullException){errors|=2;}
        try{Physics2D.GetRayIntersectionNonAlloc(ray,null);}
        catch(System.ArgumentNullException){errors|=4;}
    }
#pragma warning restore CS0618
}
