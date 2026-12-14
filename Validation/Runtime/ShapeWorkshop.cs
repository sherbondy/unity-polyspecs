using System;
using UnityEngine;

namespace PolySpecs.Lab
{
    // This probe builds against the original MeshGenerator inside SampleLab.
    // It never invokes the custom inspector's asset-writing commands.
    public sealed class ShapeWorkshop : MonoBehaviour
    {
        [NonSerialized] public int complete;
        public void Generate()
        {
            for(int i=0;i<12;i++){
                int column=i%3,row=i/3;
                var owner=new GameObject("Shape "+i);
                owner.transform.SetParent(transform,false);
                owner.transform.localPosition=new Vector3((column-1)*.46f,(1.5f-row)*.42f,0);
                owner.transform.localRotation=Quaternion.Euler(12,-16,0);
                var maker=owner.AddComponent<MeshGenerator>();
                maker.Init();
                maker.type=column==0?ExtrudedPlaneShapeType.RoundedRectangle:ExtrudedPlaneShapeType.Circle;
                maker.height=.24f+row*.015f;maker.width=.36f;
                maker.depth=.045f+row*.008f;
                maker.cornerRadius=.04f+.01f*row;maker.cornerSegments=3+row*3;
                maker.corners[0]=row!=1;maker.corners[2]=row!=2;
                maker.innerRadius=column==2?.04f+row*.024f:0;
                maker.outerRadius=.159f;
                maker.segments=5+row*9;
                maker.GenerateMesh();
                maker.DeleteScript();
                if(!maker&&owner&&owner.GetComponent<MeshFilter>().sharedMesh&&owner.GetComponent<MeshRenderer>()&&
                   owner.GetComponent<MeshGenerator>()==null)complete++;
            }
        }
        void Start()=>Generate();
    }
}
