using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        const string PondDeep="152450",PondWater="155285",PondRipple="2CA6B5",PondLight="92F7E2",
            PondRock="255367",PondRim="46AC92",PondFern="116D65",PondGrass="6DD39A",
            PondPea="B6F35A",PondPink="FF779C",PondCream="FFF6CB",PondHoney="FFCD45",
            PondApricot="FE8654",PondBark="93496A",PondDark="111D40";

        // One editable mesh per moving part. Give each horizontal band its
        // own colour so the silhouettes are readable in an unlit Lens.
        sealed class PondArt
        {
            readonly List<Vector3> vertices=new List<Vector3>();
            readonly Dictionary<string,List<int>> faces=new Dictionary<string,List<int>>();
            void Triangle(string ink,int a,int b,int c)
            {
                if(!faces.TryGetValue(ink,out var group)){
                    group=new List<int>();faces.Add(ink,group);
                }
                group.Add(a);group.Add(b);group.Add(c);
            }
            static float Round(float f,float p)=>Mathf.Sign(f)*Mathf.Pow(Mathf.Abs(f),p);
            public void Stack(float x,float y,float z,float w,float d,float power,int steps,
                params (float y,float r,string ink)[] bands)
            {
                int start=vertices.Count;
                for(int i=0;i<bands.Length;i++){
                    var row=bands[i];
                    int ring=vertices.Count;
                    for(int j=0;j<steps;j++){
                        float a=(j+.5f)*2*Mathf.PI/steps;
                        float dx=Round(Mathf.Cos(a),power)*w*.5f*row.r,dz=Round(Mathf.Sin(a),power)*d*.5f*row.r;
                        vertices.Add(new Vector3(x+dx,y+row.y,z+dz));
                    }
                    if(i==0)continue;
                    for(int j=0;j<steps;j++){
                        int a=ring+j,b=ring+(j+1)%steps;
                        Triangle(row.ink,a-steps,a,b);Triangle(row.ink,a-steps,b,b-steps);
                    }
                }
                int end=vertices.Count-steps;
                for(int j=1;j<steps-1;j++){
                    Triangle(bands[0].ink,start,start+j,start+j+1);
                    Triangle(bands[bands.Length-1].ink,end,end+j+1,end+j);
                }
            }
            public void Ball(float x,float y,float z,float w,float h,float d,string ink,string shade=null,int n=10)
            {
                var shadow=shade??ink;
                Stack(x,y,z,w,d,1,n,(-h*.485f,.24f,shadow),(-h*.32f,.77f,shadow),
                    (-h*.035f,1,shadow),(h*.28f,.84f,ink),(h*.465f,.42f,ink),(h*.495f,.15f,ink));
            }
            public void Disk(float x,float y,float z,float w,float d,float h,string ink,int n=20,float power=1)
                =>Stack(x,y,z,w,d,power,n,(-h,1,ink),(0,1,ink));
            public Transform Finish(string name,Transform owner)
            {
                var mesh=new Mesh{name=name};
                mesh.SetVertices(vertices);
                mesh.subMeshCount=faces.Count;
                var materials=new List<Material>();
                int sub=0;
                foreach(var part in faces){
                    mesh.SetTriangles(part.Value,sub++);
                    materials.Add(Paint(part.Key));
                }
                mesh.RecalculateNormals();mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh,dir+"/"+name+".asset");
                var shape=Group(name,owner);
                shape.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                shape.gameObject.AddComponent<MeshRenderer>().sharedMaterials=materials.ToArray();
                return shape;
            }
        }
        static void BrookFlowers(PondArt art,float x,float z,string petals)
        {
            art.Disk(x,.076f,z,.81f,.7f,.03f,PondFern,9);
            for(int i=0;i<5;i++){
                float a=i*2*Mathf.PI/5;
                art.Ball(x+.17f*Mathf.Cos(a),.17f,z+.17f*Mathf.Sin(a),.27f,.16f,.27f,petals,null,6);
            }
            art.Ball(x,.26f,z,.22f,.19f,.22f,PondHoney,null,7);
        }
        static void BrookLandscape(Transform board)
        {
            var art=new PondArt();
            art.Stack(0,0,0,16.6f,10.4f,.27f,44,(-1.28f,.94f,PondDeep),(-.98f,.99f,PondDeep),
                (-.78f,1,PondRipple),(-.65f,.99f,PondWater));
            for(int i=0;i<54;i++){
                float x=Mathf.Sin(i*8.449f)*7.8f,z=Mathf.Sin(i*2.967f)*4.89f;
                art.Disk(x,-.616f,z,.25f+.31f*(.5f+.5f*Mathf.Cos(i*1.43f)),.05f,.018f,
                    i%6==0?PondLight:PondRipple,6);
            }
            for(int i=-1;i<=1;i++){
                float x=5.4f*i;
                art.Stack(x,0,0,4.2f,8.1f,.37f,32,(-.72f,.99f,PondDeep),(-.54f,1.02f,PondRock),
                    (-.31f,1,PondFern),(-.16f,1.015f,PondRim),(-.015f,.985f,PondGrass));
                art.Disk(x,.006f,0,3.52f,7.3f,.012f,PondRim,28,.44f);
                art.Disk(x,.028f,0,3.2f,7.07f,.012f,PondFern,28,.44f);
                for(int j=0;j<13;j++){
                    float zz=(j-6)*.502f;
                    art.Disk(x+.125f*Mathf.Sin(j*1.44f),.048f,zz,.79f+.145f*Mathf.Cos(j*1.8f),.32f,.012f,
                        j%3==0?PondGrass:PondRim,8,.67f);
                }
                for(int side=-1;side<=1;side+=2)for(int j=0;j<6;j++){
                    float zz=j*1.19f-2.97f;
                    if(Mathf.Abs(zz-1.8f)<1.02f&&((i==-1&&side==1)||(i==0&&side==-1)))continue;
                    if(Mathf.Abs(zz+1.8f)<1.02f&&((i==1&&side==-1)||(i==0&&side==1)))continue;
                    float xx=x+(1.51f+.10f*Mathf.Cos(6*i+j*1.83f))*side;
                    if((j+side+i)%3==0)BrookFlowers(art,xx,zz,(j+i)%2==0?PondPink:PondCream);
                    else{
                        art.Ball(xx,.16f,zz,.55f,.5f,.52f,PondGrass,PondFern,7);
                        art.Ball(xx-.26f*side,.17f,zz-.13f,.34f,.46f,.29f,PondPea,PondRim,6);
                    }
                }
            }
            art.Finish("Three moss islands",board);
        }
        static Transform Drawbridge(Transform board,bool right)
        {
            var art=new PondArt();
            for(int i=0;i<7;i++){
                float x=(i+.5f)*.299f;
                art.Stack(x,0,0,.275f,1.83f,.13f,8,(-.25f,1,PondBark),(-.04f,1,PondBark),
                    (.03f,.975f,i%2==0?PondApricot:PondHoney));
                foreach(float side in new[]{-.67f,.67f})art.Disk(x,.052f,side,.1f,.1f,.015f,PondDark,6);
            }
            var bridge=art.Finish(right?"East drawbridge":"West drawbridge",board);
            bridge.localPosition=new Vector3((right?2.7f:-2.7f)-1.05f,0,right?-1.8f:1.8f);
            if(right)bridge.localEulerAngles=new Vector3(0,0,64);
            return bridge;
        }

        static Transform BrookFrog(Transform runner)
        {
            var body=Group("Hop",runner);
            var frog=new PondArt();
            frog.Ball(0,0,0,1.26f,.82f,.91f,PondPea,PondRim,16);
            frog.Ball(0,-.145f,-.325f,.72f,.43f,.34f,PondCream,null,12);
            for(int side=-1;side<=1;side+=2){
                float x=.355f*side;
                frog.Ball(x,.303f,-.067f,.51f,.52f,.49f,PondPea,PondRim,12);
                frog.Ball(x,.356f,-.234f,.376f,.4f,.295f,PondCream,null,12);
                frog.Ball(x,.36f,-.35f,.228f,.271f,.136f,PondDark,null,12);
                frog.Ball(x-.034f,.412f,-.413f,.076f,.08f,.063f,PondCream,null,8);
                frog.Ball(side*.409f,.062f,-.353f,.181f,.10f,.093f,PondPink,null,8);
                frog.Ball(side*.4f,-.318f,-.191f,.422f,.235f,.44f,PondPea,PondRim);
            }
            for(int i=-3;i<=3;i++)frog.Ball(i*.049f,.044f+i*i*.005f,-.458f,.075f,.039f,.044f,PondDark,null,6);
            var face=frog.Finish("Pip the frog",body);
            face.localPosition=new Vector3(0,.56f,0);
            face.localRotation=Quaternion.Euler(37,0,0);
            return body;
        }
        static Transform BrookFirefly(Transform parent,int index)
        {
            var art=new PondArt();
            art.Ball(0,0,0,.59f,.7f,.59f,PondHoney,PondApricot,12);
            art.Ball(0,.10f,-.204f,.34f,.36f,.29f,PondCream,null,10);
            for(int k=-1;k<=1;k+=2)art.Ball(k*.37f,.23f,.093f,.44f,.26f,.55f,PondLight,PondRipple);
            var result=art.Finish("Firefly "+index,parent);
            result.localPosition=new Vector3(0,1.05f,.25f);return result;
        }
    }
}
