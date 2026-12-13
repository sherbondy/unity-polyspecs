using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class CastVolumeProbe : MonoBehaviour
    {
        public Vector3[] origins,directions,delta,half;
        public Quaternion[] rotations;
        public float[] radii;
        public Vector4[] expected;
        public int[] triangles;
        public int cursor,matches,hits,distances,normals,faces;
        public float worstDistance,worstAngle;

        void Check(int i,bool hit,RaycastHit actual)
        {
            var entry=expected[i];
            if(hit!=(entry.w>=0))return;
            matches++;
            if(!hit)return;
            hits++;
            float d=Mathf.Abs(actual.distance-entry.w)*1000;
            float angle=Vector3.Angle(actual.normal,new Vector3(entry.x,entry.y,entry.z));
            if(d<=1)distances++;
            if(angle<=3)normals++;
            if(actual.triangleIndex==triangles[i])faces++;
            worstDistance=Mathf.Max(d,worstDistance);
            worstAngle=Mathf.Max(angle,worstAngle);
        }

        void Update()
        {
            const int mask=1<<26;
            if(cursor>=origins.Length)return;
            var end=Mathf.Min(cursor+20,origins.Length);
            for(;cursor<end;cursor++){
                var p=origins[cursor];var d=directions[cursor];var t=delta[cursor];
                var r=radii[cursor];var h=half[cursor];var rot=rotations[cursor];
                bool a=Physics.SphereCast(p,r,d,out var sa,4,mask);
                bool b=Physics.CapsuleCast(p-t,p+t,r,d,out var sb,4,mask);
                bool c=Physics.BoxCast(p,h,d,out var sc,rot,4,mask);
                Check(cursor*3,a,sa);Check(cursor*3+1,b,sb);Check(cursor*3+2,c,sc);
            }
            if(cursor==origins.Length)
                LensBridge.Send("cast.volume",matches+" "+hits+" "+distances+" "+normals+" "+faces);
        }
    }
}
