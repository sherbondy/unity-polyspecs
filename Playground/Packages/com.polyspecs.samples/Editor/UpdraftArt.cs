using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEditor;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // Cut-paper scenery. Combine shapes by ink instead of exporting one
        // GameObject per tree, contour, cloud, tick and instrument marking.
        sealed class SkyPaper
        {
            readonly List<Vector3> pts=new List<Vector3>();
            readonly Dictionary<string,List<int>> inks=new Dictionary<string,List<int>>();
            void Face(string ink,int a,int b,int c)
            {
                if(!inks.TryGetValue(ink,out var indices))inks.Add(ink,indices=new List<int>());
                indices.Add(a);indices.Add(b);indices.Add(c);
            }
            public void Poly(string ink,float z,params float[] xs)
            {
                int first=pts.Count;
                for(int i=0;i<xs.Length;i+=2)pts.Add(new Vector3(xs[i],xs[i+1],z));
                for(int i=first+2;i<pts.Count;i++){
                    var a=pts[i-1]-pts[first];var b=pts[i]-pts[first];
                    if(Vector3.Cross(a,b).z>0)Face(ink,first,i,i-1);else Face(ink,first,i-1,i);
                }
            }
            public void Rect(string ink,float x,float y,float z,float w,float h,float radius)
            {
                var points=new List<float>();
                radius=Mathf.Min(radius,Mathf.Min(w,h)*.5f);
                for(int side=0;side<4;side++){
                    int dx=side==0||side==3?1:-1,dy=side<2?1:-1;
                    for(int i=0;i<=8;i++){
                        float a=(side+i/8f)*Mathf.PI*.5f;
                        points.Add(x+dx*(w*.5f-radius)+Mathf.Cos(a)*radius);
                        points.Add(y+dy*(h*.5f-radius)+Mathf.Sin(a)*radius);
                    }
                }
                Poly(ink,z,points.ToArray());
            }
            public void Sun(string ink,float x,float y,float z,float radius)
            {
                var points=new List<float>();
                for(int i=0;i<40;i++){
                    float a=Mathf.PI*i/20;
                    points.Add(x+Mathf.Cos(a)*radius);points.Add(y+Mathf.Sin(a)*radius);
                }
                Poly(ink,z,points.ToArray());
            }
            public void Strip(string ink,float x,float y,float z,float width,float height,float tilt)
            {
                var a=Quaternion.Euler(0,0,-tilt);
                var u=a*(Vector3.right*width*.5f);var v=a*(Vector3.up*height*.5f);
                Poly(ink,z,x-u.x-v.x,y-u.y-v.y,x-u.x+v.x,y-u.y+v.y,
                    x+u.x+v.x,y+u.y+v.y,x+u.x-v.x,y+u.y-v.y);
            }
            public void Peak(float x,float baseY,float z,float w,float h,string face,string shadow,bool snowy)
            {
                float l=x-w*.5f,r=x+w*.5f,y=baseY+h;
                Poly(face,z,l,baseY,x,y,x+.12f*w,baseY);
                Poly(shadow,z,x+.12f*w,baseY,x,y,r,baseY);
                if(!snowy)return;
                float foot=y-.22f*h;
                Poly("FFEDCB",z-.005f,x-.11f*w,foot,x,y,x+.0264f*w,foot);
                Poly("B6D6DD",z-.005f,x+.0264f*w,foot,x,y,x+.11f*w,foot);
                Poly("FFEDCB",z-.005f,x-.08f*w,foot,x-.046f*w,foot-.038f*h,x,foot);
            }
            public void Tree(float x,float y,float z,float h,string ink)
            {
                Poly(ink,z,x-h*.3f,y,x,y+h,x+h*.3f,y);
            }
            public void Globe(int divisions,int lobes)
            {
                // A billowed 12-gore envelope, indexed from neck to crown.
                float[] height={-.116f,-.088f,-.034f,.023f,.073f,.112f,.137f,.148f};
                float[] width={.034f,.059f,.111f,.134f,.129f,.103f,.058f,.004f};
                int columns=divisions*lobes;
                for(int y=0;y<height.Length;y++){
                    for(int i=0;i<columns;i++){
                        var angle=i*2*Mathf.PI/columns;
                        var r=width[y]*(.974f+.026f*Mathf.Sin(Mathf.PI*(i%divisions)/divisions));
                        pts.Add(new Vector3(Mathf.Cos(angle)*r,height[y],Mathf.Sin(angle)*r));
                    }
                }
                string[] fabric={"F35342","FFE0A3","FF9442","FFF3CE"};
                for(int y=0;y<height.Length-1;y++)for(int i=0;i<columns;i++){
                    int a=y*columns+i,b=y*columns+(i+1)%columns;
                    string ink=y==0||y==6?"BB403C":fabric[i/divisions%4];
                    Face(ink,a,a+columns,b);Face(ink,b,a+columns,b+columns);
                }
            }
            public MeshRenderer Make(Transform parent,string name,float x=0,float y=0,float z=0,bool lit=false)
            {
                var mesh=new Mesh{name=name};
                mesh.SetVertices(pts);mesh.subMeshCount=inks.Count;
                int index=0;
                foreach(var layer in inks.Values)mesh.SetTriangles(layer,index++);
                mesh.RecalculateNormals();mesh.RecalculateBounds();
                mesh.uv=new Vector2[pts.Count];
                AssetDatabase.CreateAsset(mesh,dir+"/"+name+".asset");
                var group=Group(name,parent,x,y,z);
                group.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                var renderer=group.gameObject.AddComponent<MeshRenderer>();
                renderer.sharedMaterials=inks.Keys.Select(t=>Paint(t,lit)).ToArray();
                return renderer;
            }
        }

        static void UpdraftValley(Transform root,Updraft game)
        {
            var sky=new SkyPaper();
            sky.Rect("699AAB",0,.201f,.368f,1.935f,1.087f,.087f);
            sky.Rect("142C48",0,.2f,.36f,1.91f,1.064f,.084f);
            sky.Rect("4188AA",0,.14f,.34f,1.83f,.78f,.057f);
            sky.Rect("6DBAC4",0,.078f,.332f,1.828f,.603f,.063f);
            sky.Rect("F8BB87",0,.01f,.318f,1.823f,.408f,.052f);
            sky.Sun("FFDA88",-.388f,.301f,.309f,.172f);
            sky.Sun("FFEFBB",-.388f,.301f,.308f,.144f);
            sky.Peak(-.53f,-.205f,.273f,.727f,.537f,"8E91B0","666895",true);
            sky.Peak(-.316f,-.204f,.264f,.913f,.603f,"999DC4","7672A5",true);
            sky.Peak(.546f,-.209f,.26f,.675f,.565f,"999DC4","7672A5",true);
            sky.Peak(.255f,-.235f,.243f,.956f,.69f,"5F94B6","42638E",true);
            sky.Peak(-.62f,-.222f,.216f,.485f,.452f,"427D96","2B5979",false);
            sky.Peak(-.03f,-.226f,.2f,1.14f,.497f,"437995","2B5979",false);
            sky.Peak(.573f,-.218f,.191f,.576f,.425f,"427D96","2B5979",false);
            sky.Rect("2E6780",0,-.174f,.171f,1.7f,.26f,.03f);
            var rnd=new System.Random(9923);
            for(int k=0;k<38;k++){
                float x=(k-18.5f)*.044f,t=Mathf.Abs(x);
                float y=-.12f+.19f*t+.036f*Mathf.Cos(11*x);
                sky.Tree(x,y-.14f,.147f,rnd.Next(12,24)*.013f,k%2==0?"19455B":"21536A");
            }
            sky.Rect("122A40",0,-.215f,.12f,1.68f,.207f,.034f);
            sky.Rect("397791",0,-.112f,.113f,1.48f,.009f,.004f);
            sky.Make(root,"Outpost valley");
            game.clouds=new Transform[2];
            for(int n=0;n<2;n++){
                var cloud=new SkyPaper();
                const string cream="FFEFD3";
                cloud.Sun(cream,0,.02f,0,.046f);
                cloud.Sun(cream,-.05f,.013f,0,.029f);
                cloud.Sun(cream,.041f,.007f,0,.026f);
                cloud.Rect(cream,0,0,-.003f,.211f,.042f,.021f);
                game.clouds[n]=cloud.Make(root,"Cloud "+n,n==0?-.653f:.494f,n==0?.255f:.315f,.175f).transform;
            }
            game.ports=new Transform[3];game.lights=new GameObject[3];game.progress=new GameObject[3];
            for(int i=0;i<3;i++){
                var p=game.ports[i]=Group("Outpost "+i,root,(i==0?-1:i==1?1:0)*.474f,i==0?.133f:i==1?.035f:.227f,.103f);
                var port=new SkyPaper();
                var height=p.localPosition.y+.16f;
                port.Rect("153C50",0,-height*.5f,0,.031f,height,.012f);
                port.Rect("0B3341",0,0,-.005f,.187f,.041f,.02f);
                port.Rect("F7C98B",0,.017f,-.009f,.167f,.014f,.006f);
                port.Make(p,"Pier "+i);
                game.lights[i]=Disc(p,"Outpost lamp",Mint,0,.002f,-.03f,.028f,.01f).gameObject;
                game.lights[i].SetActive(false);
                game.progress[i]=Disc(root,"Delivery "+i,Mint,(i-1)*.05f+.129f,.545f,-.014f,.026f,.008f).gameObject;
                game.progress[i].SetActive(false);
                Disc(root,"Map "+i,"405B74",(i-1)*.05f+.129f,.549f,.003f,.033f,.012f);
            }
        }
    }
}
