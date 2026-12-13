using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class MorphProbe : MonoBehaviour
    {
        public SkinnedMeshRenderer pad,skinned,driven;
        public bool catalog;
        public int frame;
        public float reported;
        void Start()
        {
            var mesh=skinned.sharedMesh;
            catalog=mesh.vertexCount==6&&mesh.blendShapeCount==2&&
                mesh.GetBlendShapeName(0)=="Press"&&mesh.GetBlendShapeIndex("Twist")==1&&
                mesh.GetBlendShapeFrameCount(0)==2&&mesh.GetBlendShapeFrameWeight(0,1)==100f;
        }
        void Update()
        {
            float w=Mathf.PingPong(frame*5f,100);
            frame++;
            if(frame>50)w=82;
            pad.SetBlendShapeWeight(0,w);
            pad.SetBlendShapeWeight(1,30);
            skinned.SetBlendShapeWeight(0,100-w);
            skinned.SetBlendShapeWeight(1,w*.5f);
            reported=pad.GetBlendShapeWeight(0);
            if(frame==51&&catalog&&reported==82&&skinned.GetBlendShapeWeight(0)==18)
                Debug.Log("PolySpecs blend shape weights PASS");
        }
    }
}
