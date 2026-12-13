using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class SweepProbe : MonoBehaviour
    {
        public Rigidbody body;
        public BoxCollider gate;
        public int passed;
        public float first;
        public bool trace;
        void Start()
        {
            const int mask=1<<26;
            var origin=body.position;
            var ray=new Ray(origin,Vector3.forward);
            var h=Vector3.one*.1f;
            var a=origin+Vector3.up*.2f;var b=origin-Vector3.up*.2f;
            if(Physics.SphereCast(ray,.1f,out var hit,6,mask)&&hit.collider==gate){
                first=hit.distance;if(Mathf.Abs(first-1.8f)<.001f)passed++;
            }
            var records=Physics.SphereCastAll(origin,.1f,Vector3.forward,6,mask);
            if(records.Length==2)passed++;
            var buf=new RaycastHit[5];
            if(Physics.SphereCastNonAlloc(ray,.1f,buf,6,mask,QueryTriggerInteraction.Ignore)==2)passed++;
            if(Physics.BoxCast(origin,h,Vector3.forward,out var bh,Quaternion.identity,5,mask)&&
                bh.collider==gate&&Mathf.Abs(bh.distance-first)<.001f)passed++;
            if(Physics.BoxCastAll(origin,h,Vector3.forward,Quaternion.identity,6,mask).Length==2)passed++;
            if(Physics.BoxCastNonAlloc(origin,h,Vector3.forward,buf,Quaternion.identity,6,mask)==2)passed++;
            if(Physics.CapsuleCast(a,b,.1f,Vector3.forward,out var ch,5,mask)&&ch.collider==gate&&
                Mathf.Abs(ch.distance-first)<.001f)passed++;
            if(Physics.CapsuleCastAll(a,b,.1f,Vector3.forward,6,mask).Length==2)passed++;
            if(Physics.CapsuleCastNonAlloc(a,b,.1f,Vector3.forward,buf,6,mask)==2)passed++;
            if(body.SweepTest(Vector3.forward,out var swept,6,QueryTriggerInteraction.Ignore)&&swept.collider==gate)passed++;
            if(body.SweepTestAll(Vector3.forward,6,QueryTriggerInteraction.Ignore).Length==2)passed++;
            if(!Physics.SphereCast(ray,.1f,1.7f,mask))passed++;
            if(trace)LensBridge.Send("sweep.result",passed.ToString());
        }
    }
}
