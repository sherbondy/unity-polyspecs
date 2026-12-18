using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

namespace PolySpecs.Checks
{
    public sealed class PointerDeckProbe : MonoBehaviour
    {
        public Camera eye;
        public EventSystem system;
        public GraphicRaycaster front;
        public PhysicsRaycaster solid;
        public Physics2DRaycaster flat;
        public RibbonGraphic ribbon;
        public Image background;
        public RectMask2D window;
        public CanvasGroup blocker;
        public GameObject box,tile;
        public int streams,queries;

        void RoundTrip()
        {
            var mesh=new Mesh();
            using(var helper=new VertexHelper()){
                var sample=UIVertex.simpleVert;
                sample.position=Vector3.left;
                sample.uv0=new Vector4(.2f,.4f,.6f,.8f);
                sample.uv3=new Vector4(2,3,4,5);
                sample.color=new Color32(11,77,202,255);
                helper.AddVert(sample);
                sample.position=Vector3.up;
                helper.AddVert(sample);
                helper.AddVert(Vector3.right,Color.white,Vector4.one);
                helper.AddTriangle(0,1,2);
                if(helper.currentIndexCount==3&&helper.currentVertCount==3)streams++;
                helper.PopulateUIVertex(ref sample,0);
                if(sample.position==Vector3.left&&sample.color.g==77&&sample.uv3.w==5)streams++;
                sample.position=Vector3.down;
                helper.SetUIVertex(sample,0);
                helper.FillMesh(mesh);
            }
            using(var helper=new VertexHelper(mesh)){
                var vertices=new List<UIVertex>();
                helper.GetUIVertexStream(vertices);
                if(vertices.Count==3&&vertices[0].position==Vector3.down&&vertices[1].position==Vector3.up&&
                   vertices[1].color.b==202&&vertices[1].uv3==new Vector4(2,3,4,5))streams++;
                helper.Clear();
                helper.AddUIVertexTriangleStream(vertices);
                helper.AddUIVertexStream(vertices,new List<int>{0,2,1});
#if UNITY_6000_7_OR_NEWER
                const int expected=3; // uGUI 2.7 replaces non-empty streams independently.
#else
                const int expected=6; // Earlier versions append raw indices.
#endif
                if(helper.currentVertCount==3&&helper.currentIndexCount==expected)streams++;
                helper.FillMesh(mesh);
                var indices=mesh.triangles;
                if(indices.Length==expected&&indices[expected-3]==0&&indices[expected-2]==2&&indices[expected-1]==1&&
                   mesh.vertexCount==3&&mesh.vertices[0]==Vector3.down)streams++;
            }
            Destroy(mesh);
        }

        void Inspect()
        {
            var point=(Vector2)eye.WorldToScreenPoint(ribbon.transform.position);
            var data=new PointerEventData(system){position=point};
            var results=new List<RaycastResult>{default};
            solid.enabled=false;flat.enabled=false;
            system.RaycastAll(data,results);
            if(results.Count==2&&results[0].gameObject==ribbon.gameObject&&results[1].gameObject==background.gameObject)queries++;
            if(results.Count==0)return;
            var top=results[0];
            if(top.isValid&&top.module==front&&top.module.eventCamera==eye&&top.screenPosition==point&&
                top.worldNormal==Vector3.back&&top.depth==ribbon.depth&&top.index==0)queries++;
            data.pointerCurrentRaycast=top;
            top.Clear();
            if(!top.isValid&&data.pointerCurrentRaycast.isValid&&data.enterEventCamera==eye)queries++;
            blocker.blocksRaycasts=false;
            system.RaycastAll(data,results);
            if(results.Count==1&&!ribbon.Raycast(point,eye))queries++;
            blocker.blocksRaycasts=true;
            front.Raycast(data,results);
            if(results.Count==3&&results[1].gameObject==ribbon.gameObject&&results[1].index==1)queries++;
            data.position=eye.WorldToScreenPoint(ribbon.transform.TransformPoint(new Vector3(90,0,0)));
            system.RaycastAll(data,results);
            if(results.Count==1&&results[0].gameObject==background.gameObject&&!ribbon.Raycast(data.position,eye))queries++;
            data.position=point;
            front.blockingObjects=GraphicRaycaster.BlockingObjects.ThreeD;
            system.RaycastAll(data,results);
            if(results.Count==0)queries++;
            solid.enabled=true;
            system.RaycastAll(data,results);
            if(results.Count==1&&results[0].gameObject==box&&results[0].module==solid)queries++;
            solid.enabled=false;
            flat.enabled=true;
            front.blockingObjects=GraphicRaycaster.BlockingObjects.TwoD;
            system.RaycastAll(data,results);
            if(results.Count==1&&results[0].gameObject==tile&&results[0].module==flat)queries++;
            flat.enabled=false;
            front.blockingObjects=GraphicRaycaster.BlockingObjects.None;
            data.position=-Vector2.one;
            system.RaycastAll(data,results);
            if(results.Count==0)queries++;
        }

        public bool done;
        int age;
        void Update()
        {
            if(++age!=4)return;
            RoundTrip();
            Inspect();
            ribbon.Inset(7);
            ribbon.rectTransform.sizeDelta=new Vector2(256,76);
            done=true;
        }
    }
}
