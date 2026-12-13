using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class SurfaceProbe : MonoBehaviour
    {
        public MeshCollider floor,solid;
        public SphereCollider ball;
        public int passed;
        public int face;
        public Vector3 bary,point;
        public Vector2 uv,secondary;
        public float separation;
        public Vector3 direction;
        public bool trace;

        void Start()
        {
            const int mask=1<<27;
            var start=new Vector3(.67f,2,.13f);
            var ray=new Ray(start,Vector3.down);
            if(!Physics.Raycast(Vector3.up*2,Vector3.down,4,mask))passed++;
            if(floor.Raycast(ray,out var hit,4)){
                face=hit.triangleIndex;
                point=hit.point;
                uv=hit.textureCoord;
                secondary=hit.textureCoord2;
                bary=hit.barycentricCoordinate;
                if(face>=0&&Mathf.Abs(bary.x+bary.y+bary.z-1)<.001f&&
                    Mathf.Abs(uv.x-.835f)<.001f&&Mathf.Abs(secondary.x-.565f)<.001f)passed++;
            }
            if(Physics.Linecast(start,start+Vector3.down*4,out var line,mask)&&line.collider==floor&&line.triangleIndex==face)passed++;
            var saved=Physics.queriesHitBackfaces;
            Physics.queriesHitBackfaces=false;
            if(!Physics.Raycast(start+Vector3.down*4,Vector3.up,4,mask))passed++;
            Physics.queriesHitBackfaces=true;
            if(Physics.Raycast(start+Vector3.down*4,Vector3.up,out var reverse,4,mask)&&reverse.normal.y>0)passed++;
            Physics.queriesHitBackfaces=saved;
            if(!floor.convex&&solid.convex&&solid.ClosestPoint(solid.transform.position)==solid.transform.position)passed++;
            if(Physics.CheckCapsule(start,point,.05f,mask)&&!Physics.CheckCapsule(Vector3.up,Vector3.down,.05f,mask))passed++;
            var buffer=new Collider[2];
            if(Physics.OverlapCapsuleNonAlloc(start,point,.05f,buffer,mask)==1&&buffer[0]==floor)passed++;
            if(Physics.OverlapBoxNonAlloc(point,Vector3.one*.04f,buffer,Quaternion.identity,mask)==1&&buffer[0]==floor)passed++;
            if(Physics.OverlapSphereNonAlloc(point,.02f,buffer,mask)==1&&buffer[0]==floor)passed++;
            if(Physics.ComputePenetration(ball,point+hit.normal*.03f,Quaternion.identity,
                floor,Vector3.zero,Quaternion.identity,out direction,out separation)&&direction.y>.8f&&
                Mathf.Abs(separation-.07f)<.002f)passed++;
            if(floor.ClosestPointOnBounds(Vector3.zero)==Vector3.zero)passed++;
            if(trace)LensBridge.Send("mesh.result",passed.ToString());
        }
    }
}
