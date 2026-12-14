using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // Small batches of cut paper. Coordinates are in the scene's XY
        // plane, with separate depth for each layer in the headset.
        sealed class CutPaper
        {
            readonly List<Vector3> points=new List<Vector3>();
            readonly Dictionary<string,List<int>> triangles=new Dictionary<string,List<int>>();
            void Face(string ink,int a,int b,int c)
            {
                if(!triangles.TryGetValue(ink,out var faces)){
                    faces=new List<int>();triangles.Add(ink,faces);
                }
                faces.Add(a);
                if(Vector3.Cross(points[b]-points[a],points[c]-points[a]).z>0){faces.Add(c);faces.Add(b);}
                else{faces.Add(b);faces.Add(c);}
            }
            public void Triangle(string ink,float x,float y,float w,float h,float z)
            {
                int start=points.Count;
                points.Add(new Vector3(x-w/2,y,z));points.Add(new Vector3(x,y+h,z));points.Add(new Vector3(x+w/2,y,z));
                Face(ink,start,start+1,start+2);
            }
            public void Stroke(string ink,float x,float y,float a,float b,float width,float z)
            {
                var l=new Vector3(x,y,z);var r=new Vector3(a,b,z);
                var offset=new Vector3(y-b,a-x,0).normalized*(width/2);
                int i=points.Count;
                points.Add(l+offset);points.Add(l-offset);points.Add(r-offset);points.Add(r+offset);
                Face(ink,i,i+1,i+2);Face(ink,i,i+2,i+3);
            }
            public void Round(string ink,float x,float y,float width,float height,float radius,float z,int steps=9)
            {
                int start=points.Count;
                points.Add(new Vector3(x,y,z));
                for(int k=0;k<4;k++){
                    float dx=(width*.5f-radius)*(k==0||k==3?1:-1);
                    float dy=(height*.5f-radius)*(k<2?1:-1);
                    for(int i=0;i<steps;i++){
                        float angle=(k+(float)i/(steps-1))*Mathf.PI*.5f;
                        points.Add(new Vector3(x+dx+radius*Mathf.Cos(angle),y+dy+radius*Mathf.Sin(angle),z));
                    }
                }
                for(int i=0;i<steps*4;i++)Face(ink,start,start+1+i,start+1+(i+1)%(steps*4));
            }
            public void Disk(string ink,float x,float y,float r,float z) => Round(ink,x,y,2*r,2*r,r,z,10);
            public void Spark(string ink,float x,float y,float r,float z)
            {
                int first=points.Count;
                points.Add(new Vector3(x,y,z));
                for(int i=0;i<8;i++){
                    float d=i%2==0?r:r*.3f;
                    points.Add(new Vector3(x+Mathf.Cos(i*Mathf.PI/4)*d,y+Mathf.Sin(i*Mathf.PI/4)*d,z));
                }
                for(int i=0;i<8;i++)Face(ink,first,first+1+i,first+1+(i+1)%8);
            }
            public Transform Finish(string name,Transform owner)
            {
                var mesh=new Mesh{name=name};
                mesh.SetVertices(points);
                mesh.subMeshCount=triangles.Count;
                var paints=new List<Material>();
                int sub=0;
                foreach(var item in triangles){
                    mesh.SetTriangles(item.Value,sub++);
                    paints.Add(Paint(item.Key));
                }
                mesh.RecalculateNormals();
                mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh,dir+"/"+name+".asset");
                var shape=Group(name,owner);
                shape.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                shape.gameObject.AddComponent<MeshRenderer>().sharedMaterials=paints.ToArray();
                return shape;
            }
        }
        const string RailNight="101832",RailSky="24346B",RailBlue="82ECF4",RailSun="FFD45D",RailCream="FFF3D2",
            RailOrange="FF784F",RailTeal="0D7384",RailPeak="554BA4",RailSlate="34478D";

        static float RailX(float t)=>Mathf.Lerp(-.548f,.548f,t);
        static float RailY(float t,bool up)
        {
            float k=Mathf.SmoothStep(0,1,Mathf.Min(t,1-t)/.205f);
            return .017f+(up?.145f:-.145f)*k;
        }

        static void RailValley(Transform root)
        {
            var scene=new CutPaper();
            scene.Round(RailNight,0,.025f,1.23f,.756f,.136f,.106f);
            scene.Round(RailSky,0,.025f,1.21f,.734f,.128f,.101f);
            scene.Disk(RailPeak,.31f,.225f,.122f,.096f);
            scene.Disk(RailOrange,.31f,.225f,.098f,.093f);
            scene.Disk(RailSun,.31f,.225f,.079f,.09f);
            for(int i=0;i<4;i++){
                float x=-.36f+i*.14f;
                scene.Round(RailSlate,x,.278f+.017f*(i%3),.12f,.014f,.007f,.092f,5);
                scene.Round(RailSlate,x-.04f,.256f+.017f*(i%3),.053f,.008f,.004f,.091f,5);
            }
            var random=new System.Random(45);
            for(int i=0;i<30;i++){
                float x=(float)random.NextDouble()*1.04f-.52f;
                float y=.216f+(float)random.NextDouble()*.135f;
                if(Mathf.Abs(x-.31f)<.12f)continue;
                if(i%6==0)scene.Spark(RailCream,x,y,.014f,.085f);
                else scene.Disk(RailBlue,x,y,.0028f,.083f);
            }
            for(int i=0;i<6;i++){
                float x=-.438f+i*.176f;
                float h=i==1?.29f:i==4?.213f:(i%2==0?.173f:.196f);
                scene.Triangle(RailPeak,x,.012f,.312f,h,.077f);
                if(i==1||i==4)scene.Triangle(RailCream,x,.012f+h*.84f,.05f,h*.16f,.073f);
            }
            for(int i=0;i<17;i++){
                float x=-.502f+.061f*i;
                float h=.023f+.061f*(float)random.NextDouble();
                scene.Triangle(RailNight,x,.009f,.061f,h,.067f);
                scene.Triangle(RailNight,x,.009f+h*.35f,.048f,h*.93f,.066f);
            }
            scene.Round(RailNight,0,.017f,1.14f,.038f,.018f,.061f);
            for(int i=0;i<7;i++){
                float x=-.46f+.15f*i;
                scene.Round(RailPeak,x,-.041f,.065f,.006f,.003f,.07f,4);
                scene.Round(RailTeal,x+.02f,-.065f,.10f,.009f,.0045f,.068f,4);
            }
            scene.Disk(RailBlue,-.278f,-.23f,.042f,.059f);
            scene.Disk(RailSky,-.255f,-.212f,.04f,.055f);
            scene.Spark(RailCream,-.238f,-.205f,.012f,.052f);
            for(int i=0;i<9;i++){
                float x=-.47f+.116f*i;
                if(Mathf.Abs(x+.26f)<.10f)continue;
                scene.Spark(i%3==1?RailSun:RailBlue,x,-.224f+.026f*Mathf.Sin(i*2),i%2==0?.012f:.006f,.051f);
            }
            scene.Finish("Dusk valley",root);

            var lines=new CutPaper();
            for(int lane=0;lane<2;lane++){
                bool up=lane==0;
                var tint=up?RailSun:RailBlue;
                float y=up?.145f:-.145f;
                for(int i=0;i<=42;i++){
                    float t=i/42f;
                    lines.Stroke(RailNight,RailX(t),RailY(t,up)-.019f,RailX(t),RailY(t,up)+.019f,.011f,.032f);
                }
                for(int i=0;i<80;i++){
                    float t=i/80f,u=(i+1)/80f;
                    float x=RailX(t),a=RailX(u),p=RailY(t,up),b=RailY(u,up);
                    lines.Stroke(RailNight,x,p,a,b,.026f,.029f);
                    for(int k=-1;k<=1;k+=2){
                        float offset=k*.008f;
                        lines.Stroke(tint,x,p+offset,a,b+offset,.0054f,.023f);
                    }
                }
                for(int j=0;j<3;j++){
                    float x=-.037f+.037f*j;
                    lines.Stroke(tint,x-.007f,.018f+y*.48f+.007f,x,.018f+y*.48f,.004f,.009f);
                    lines.Stroke(tint,x-.007f,.018f+y*.48f-.007f,x,.018f+y*.48f,.004f,.009f);
                }
            }
            lines.Finish("Two lines",root);
            var portals=new CutPaper();
            for(int j=-1;j<=1;j+=2){
                float x=.55f*j;
                portals.Round(RailNight,x,.036f,.103f,.194f,.051f,-.095f);
                portals.Round(RailSlate,x,.036f,.075f,.156f,.037f,-.098f);
                portals.Round(RailNight,x,.036f,.051f,.133f,.025f,-.1f);
                portals.Disk(RailCream,x,.093f,.008f,-.103f);
                portals.Disk(RailOrange,x,.064f,.008f,-.103f);
            }
            portals.Finish("Portals",root);
        }
    }
}
