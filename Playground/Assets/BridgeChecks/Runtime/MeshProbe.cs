using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class MeshProbe : MonoBehaviour
    {
        public MeshFilter editable,shared,outline;
        public Mesh source;
        public CustomCollider2D custom;
        public bool trace;
        public int passed;
        Mesh wave;
        Vector3[] positions;
        const int Steps=40;

        void Start()
        {
            var group=new PhysicsShapeGroup2D();
            if(custom.GetCustomShapes(group)==1&&group.GetShape(0).shapeType==PhysicsShapeType2D.Circle)passed++;
            group.Clear();
            group.AddBox(Vector2.zero,new Vector2(.42f,.13f),0,.04f);
            group.AddCircle(new Vector2(.18f,.02f),.12f);
            group.AddCapsule(new Vector2(-.19f,0),new Vector2(-.28f,.09f),.05f);
            group.AddEdges(new List<Vector2>{new Vector2(-.22f,0),new Vector2(-.1f,.1f),new Vector2(-.09f,.06f)},.02f);
            if(group.shapeCount==4&&group.vertexCount==10&&group.GetShape(2).vertexStartIndex==5)passed++;
            var points=new List<Vector2>();
            group.GetShapeVertices(2,points);
            if(points.Count==2&&Mathf.Abs(points[1].x+.28f)<.0001f)passed++;
            custom.SetCustomShapes(group);
            group.SetShapeVertex(1,0,new Vector2(.21f,.04f));
            group.SetShapeRadius(1,.14f);
            custom.SetCustomShape(group,1,1);
            group.Clear();
            if(custom.customVertexCount==10&&custom.GetCustomShapes(group,1,1)==1&&
                Mathf.Abs(group.GetShapeVertex(0,0).x-.21f)<.0001f&&Mathf.Abs(group.GetShape(0).radius-.14f)<.0001f)passed++;
            custom.ClearCustomShapes(3,1);
            if(custom.customShapeCount==3&&custom.GetShapes(group)==3&&group.vertexCount==7)passed++;
            var contour=custom.CreateMesh(false,false,true);
            outline.mesh=contour;
            if(contour&&contour.vertexCount>20&&contour.triangles.Length>36&&Mathf.Abs(contour.bounds.size.x-.68f)<.002f)passed++;

            if(source==editable.sharedMesh&&editable.sharedMesh==shared.sharedMesh&&source.vertexCount==4)passed++;
            var copy=editable.mesh;
            if(copy!=source&&editable.mesh==copy&&editable.sharedMesh==copy&&shared.sharedMesh==source)passed++;
            var p=copy.vertices;
            p[1].x+=.03f;
            copy.vertices=p;
            copy.RecalculateBounds();
            if(Mathf.Abs(copy.vertices[1].x-source.vertices[1].x-.03f)<.0001f&&copy.triangles[1]==2)passed++;
            var clone=Instantiate(copy);
            clone.Clear();
            if(clone.vertexCount==0&&copy.vertexCount==4)passed++;
            wave=clone;
            wave.MarkDynamic();
            positions=new Vector3[(Steps+1)*2];
            var colors=new Color[positions.Length];
            var uv=new List<Vector2>();
            var indices=new List<int>();
            for(int i=0;i<=Steps;i++){
                float t=i/(float)Steps;
                int k=i*2;
                positions[k]=new Vector3((t-.5f)*1.4f,-.05f,0);
                positions[k+1]=positions[k]+Vector3.up*.15f;
                uv.Add(new Vector2(t,0));uv.Add(new Vector2(t,1));
                colors[k]=Color.Lerp(new Color(.05f,.17f,.85f),new Color(.15f,.8f,.62f),t);
                colors[k+1]=Color.Lerp(new Color(.2f,.72f,1),new Color(.98f,1,.2f),t);
                if(i>0){
                    indices.Add(k-2);indices.Add(k-1);indices.Add(k);
                    indices.Add(k);indices.Add(k-1);indices.Add(k+1);
                }
            }
            wave.SetVertices(positions);wave.SetColors(colors);wave.SetUVs(0,uv);
            wave.SetTriangles(indices,0,true);wave.RecalculateNormals();wave.RecalculateTangents();
            if(wave.vertexCount==82&&wave.normals[0].z<-.99f&&wave.tangents[0].x>.99f)passed++;
            if(wave.GetTriangles(0).Length==Steps*6&&wave.GetIndexCount(0)==Steps*6&&wave.subMeshCount==1)passed++;
            wave.GetUVs(0,uv);
            if(uv.Count==82&&uv[81].x==1&&wave.colors[0].b>.8f&&Mathf.Abs(wave.bounds.size.x-1.4f)<.0001f)passed++;
            editable.sharedMesh=wave;
            if(shared.sharedMesh==source&&editable.sharedMesh==wave)passed++;
            if(trace)LensBridge.Send("mesh.ready",passed.ToString());
        }

        int frame;
        void Update()
        {
            if(!wave)return;
            frame++;
            for(int i=0;i<=Steps;i++){
                float t=i/(float)Steps;
                float y=Mathf.Sin(t*8+Time.time*2)*.09f;
                positions[i*2].y=y;
                positions[i*2+1].y=y+.13f+.07f*Mathf.Cos(t*11-Time.time*1.4f);
            }
            wave.SetVertices(positions);
            wave.RecalculateBounds();
            if(frame==45&&wave.vertices[14].y==positions[14].y&&wave.bounds.size.y>.15f&&trace)
                LensBridge.Send("mesh.frames",passed.ToString());
        }
    }
}
