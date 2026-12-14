using System;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class PrimitiveProbe : MonoBehaviour
    {
        [NonSerialized] public int[] facts=new int[36];
        [NonSerialized] public float[] sizes=new float[24];
        [NonSerialized] public string[] names=new string[6];
        void Start()=>Collect();
        public void Collect()
        {
            for(int i=0;i<6;i++){
                var shape=(PrimitiveType)i;
                var part=GameObject.CreatePrimitive(shape);
                part.transform.SetParent(transform,false);
                part.transform.localPosition=Vector3.right*((i-2.5f)*12f);
                Physics.SyncTransforms();
                var collider=part.GetComponent<Collider>();
                var mesh=part.GetComponent<MeshFilter>().sharedMesh;
                var direction=shape==PrimitiveType.Quad?Vector3.forward:Vector3.down;
                var ray=new Ray(part.transform.position-direction*3f,direction);
                var found=Physics.Raycast(ray,out RaycastHit hit,5f);
                names[i]=part.name;
                facts[i*6]=mesh.vertexCount;
                facts[i*6+1]=part.GetComponent<Renderer>().sharedMaterial?1:0;
                facts[i*6+2]=collider is SphereCollider?1:collider is CapsuleCollider?2:collider is BoxCollider?3:collider is MeshCollider?4:0;
                facts[i*6+3]=found&&hit.collider==collider?1:0;
                facts[i*6+4]=part.GetComponents<Collider>().Length;
                facts[i*6+5]=part.gameObject==part?1:0;
                var size=collider.bounds.size;
                sizes[i*4]=size.x;sizes[i*4+1]=size.y;sizes[i*4+2]=size.z;
                sizes[i*4+3]=found?hit.distance:-1;
            }
        }
    }
}
