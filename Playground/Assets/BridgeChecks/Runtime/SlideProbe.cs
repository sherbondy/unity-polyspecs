using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class SlideProbe : MonoBehaviour
    {
        public Rigidbody2D mover;
        public BoxCollider2D gate;
        public ContactFilter2D filter;
        public int passed;
        public bool trace;
        void Start()
        {
            var start=mover.position;
            var hits=new List<RaycastHit2D>();
            if(mover.Cast(Vector2.right,filter,hits,4)==1&&hits[0].collider==gate&&Mathf.Abs(hits[0].distance-.995f)<.001f)passed++;
            var d=Physics2D.Distance(mover.GetComponent<BoxCollider2D>(),gate);
            if(d.isValid&&d.normal.x<-.99f&&Mathf.Abs(d.distance-.98f)<.001f)passed++;
            var movement=new Rigidbody2D.SlideMovement{gravity=Vector2.zero,surfaceAnchor=Vector2.zero,useNoMove=true};
            movement.SetLayerMask(1<<27);
            var slide=mover.Slide(new Vector2(2,.5f),1,movement);
            if(slide.iterationsUsed==2&&slide.slideHit.collider==gate&&Mathf.Abs(slide.position.x-start.x-.9853f)<.001f)passed++;
            if(slide.remainingVelocity.sqrMagnitude<.001f&&mover.position==start)passed++;
            var casts=new RaycastHit2D[3];
            if(Physics2D.CircleCast(start,.5f,Vector2.right,filter,casts,4)==1&&Mathf.Abs(casts[0].distance-1.005f)<.001f)passed++;
            if(Physics2D.BoxCast(start,Vector2.one,0,Vector2.right,filter,hits,4)==1&&hits[0].collider==gate)passed++;
            var overlaps=new List<Collider2D>();
            if(Physics2D.OverlapCapsule(start+Vector2.right*2,Vector2.one,CapsuleDirection2D.Horizontal,0,filter,overlaps)==1&&overlaps[0]==gate)passed++;
            var test=ContactFilter2D.noFilter;
            test.SetLayerMask(1<<27);
            test.SetNormalAngle(150,210);
            if(test.isFiltering&&!test.IsFilteringNormalAngle(Vector2.left)&&test.IsFilteringNormalAngle(Vector2.up))passed++;
            if(!test.IsFilteringLayerMask(gate.gameObject)&&test.IsFilteringLayerMask(mover.gameObject))passed++;
            if(Physics2D.Raycast(start,Vector2.right,test,casts,4)==1&&casts[0].normal.x<-.99f)passed++;
            if(trace)LensBridge.Send("slide.result",passed.ToString());
        }
    }
}
