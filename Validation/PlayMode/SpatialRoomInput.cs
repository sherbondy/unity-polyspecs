#if UNITY_EDITOR
using PolySpecs;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // Post a tracked pose before room placement and the sample Update.
    [DefaultExecutionOrder(-31800)]
    public sealed class SpatialRoomInput : MonoBehaviour
    {
        public Vector3[] aim;
        public bool[] pressed;
        public Vector3 normal;
        public Camera eye;

        void Update()
        {
            if (normal.sqrMagnitude>0) SpecsSurface.Submit(new Vector3(.8f,1.85f,1.1f),normal);
            for(int i=1;i<3;i++){
                var ray=new Ray(eye.transform.position,(aim[i]-eye.transform.position).normalized);
                SpatialInput.Submit((SpatialSource)i,SpatialMode.Ray,new Vector2(.5f,.5f),
                    ray,aim[i],Quaternion.LookRotation(ray.direction),null,pressed[i],pressed[i]?1:0);
            }
        }
    }
}
#endif
