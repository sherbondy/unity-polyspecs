using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class DepthProbe : MonoBehaviour
    {
        public MeshCollider[] targets;
        public BoxCollider box;
        public int perTarget;
        public Vector3[] positions,normals;
        public Quaternion[] rotations;
        public float[] depths;
        public int cursor,decisions,hits,within;
        public float maxMillimetres,maxDegrees;

        void Update()
        {
            if(cursor>=positions.Length)return;
            var end=Mathf.Min(cursor+32,positions.Length);
            for(;cursor<end;cursor++){
                var surface=targets[cursor/perTarget];
                bool yes=Physics.ComputePenetration(box,positions[cursor],rotations[cursor],
                    surface,surface.transform.position,surface.transform.rotation,out var n,out var d);
                if(yes!=(depths[cursor]>=0))continue;
                decisions++;
                if(!yes)continue;
                hits++;
                float mm=Mathf.Abs(d-depths[cursor])*1000;
                float degrees=Vector3.Angle(n,normals[cursor]);
                maxMillimetres=Mathf.Max(maxMillimetres,mm);
                maxDegrees=Mathf.Max(maxDegrees,degrees);
                if(mm<=2&&degrees<=3)within++;
            }
            if(cursor==positions.Length)
                LensBridge.Send("mesh.depth",decisions+" "+hits+" "+within);
        }
    }
}
