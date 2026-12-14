using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // Small solid models, with flat color per face. A shared palette lets
        // the deck, harbor and boat keep separate moving parts at low draw cost.
        sealed class HarborArt
        {
            readonly List<Vector3> vertices=new List<Vector3>();
            readonly List<Vector2> colors=new List<Vector2>();
            readonly List<int> faces=new List<int>();
            readonly Dictionary<Color32,Vector2> palette=new Dictionary<Color32,Vector2>();
            readonly Color32[] swatches=new Color32[1024];
            readonly Material paper;
            readonly Texture2D atlas;
            public HarborArt()
            {
                atlas=new Texture2D(32,32,TextureFormat.RGBA32,false){name="Harbor paint",filterMode=FilterMode.Point};
                AssetDatabase.CreateAsset(atlas,dir+"/Harbor paint.asset");
                paper=new Material(Shader.Find("Universal Render Pipeline/Unlit")??Shader.Find("Unlit/Texture")){
                    name="Shipyard",mainTexture=atlas
                };
                AssetDatabase.CreateAsset(paper,dir+"/Shipyard.mat");
            }
            Vector2 InkAt(string paint,float light)
            {
                Color c=C(paint)*light;c.a=1;
                if(palette.TryGetValue(c,out var uv))return uv;
                int i=palette.Count;
                if(i>=swatches.Length)throw new System.InvalidOperationException("Paint atlas is full.");
                swatches[i]=c;
                return palette[c]=new Vector2(((i%32)+.5f)/32,((i/32)+.5f)/32);
            }
            void Face(string paint,float light,Vector3 a,Vector3 b,Vector3 c,Vector3 d)
            {
                var uv=InkAt(paint,light);int i=vertices.Count;
                vertices.Add(a);vertices.Add(b);vertices.Add(c);vertices.Add(d);
                for(int j=0;j<4;j++)colors.Add(uv);
                if(a!=b&&b!=c&&a!=c){faces.Add(i);faces.Add(i+1);faces.Add(i+2);}
                if(a!=c&&c!=d&&a!=d){faces.Add(i);faces.Add(i+2);faces.Add(i+3);}
            }
            // A clockwise outline as seen from above.
            void Loft(string ink,float low,float high,Vector2[] outline,float x,float z,float bottom)
            {
                int n=outline.Length;
                var basePoint=new Vector3(x,low,z);
                var roof=new Vector3(x,high,z);
                for(int i=0;i<n;i++){
                    var a=outline[i];var b=outline[(i+1)%n];
                    var p=new Vector3(a.x,0,a.y);var q=new Vector3(b.x,0,b.y);
                    var outward=Vector3.Cross(q-p,Vector3.up).normalized;
                    float shade=.71f+.13f*Vector3.Dot(outward,new Vector3(-.8f,0,-.6f));
                    Face(ink,1,roof,roof+p,roof+q,roof);
                    Face(ink,.56f,basePoint,basePoint+q*bottom,basePoint+p*bottom,basePoint);
                    Face(ink,shade,basePoint+p*bottom,basePoint+q*bottom,roof+q,roof+p);
                }
            }
            public void Block(string ink,float x,float y,float z,float w,float h,float d,float bevel=0)
            {
                float a=w*.5f,b=d*.5f;
                var points=bevel>0?new[]{new Vector2(-a,-b+bevel),new Vector2(-a,b-bevel),new Vector2(-a+bevel,b),
                    new Vector2(a-bevel,b),new Vector2(a,b-bevel),new Vector2(a,-b+bevel),new Vector2(a-bevel,-b),new Vector2(-a+bevel,-b)}:
                    new[]{new Vector2(-a,-b),new Vector2(-a,b),new Vector2(a,b),new Vector2(a,-b)};
                Loft(ink,y-h*.5f,y+h*.5f,points,x,z,1);
            }
            public void Round(string ink,float x,float y,float z,float r,float h,float top=1,int sides=10)
            {
                var pts=new Vector2[sides];float f=Mathf.Max(.03f,top);
                for(int i=0;i<sides;i++){
                    float t=Mathf.PI*i*2/sides;
                    pts[i]=new Vector2(Mathf.Sin(t),Mathf.Cos(t))*(r*f);
                }
                Loft(ink,y,y+h,pts,x,z,1/f);
            }
            public void Hull(string ink,float y,float height,float w,float length,float bottom)
            {
                var points=new[]{new Vector2(-length,-w*.66f),new Vector2(-length,w*.66f),
                    new Vector2(-length*.82f,w),new Vector2(length*.52f,w),new Vector2(length*.86f,w*.56f),
                    new Vector2(length,0),new Vector2(length*.86f,-w*.56f),new Vector2(length*.52f,-w),
                    new Vector2(-length*.82f,-w)};
                Loft(ink,y,y+height,points,0,0,bottom);
            }
            public Transform Make(Transform parent,string title,float x=0,float y=0,float z=0)
            {
                var mesh=new Mesh{name=title};
                mesh.SetVertices(vertices);mesh.SetUVs(0,colors);mesh.SetTriangles(faces,0);
                mesh.RecalculateNormals();mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh,AssetDatabase.GenerateUniqueAssetPath(dir+"/"+title+".asset"));
                var target=Group(title,parent,x,y,z);
                target.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                target.gameObject.AddComponent<MeshRenderer>().sharedMaterial=paper;
                vertices.Clear();faces.Clear();colors.Clear();
                return target;
            }
            public void Finish()
            {
                atlas.SetPixels32(swatches);atlas.Apply(false,false);EditorUtility.SetDirty(atlas);
            }
        }

        static void Tug(Transform root,Breakwater game,HarborArt a)
        {
            a.Hull("13273E",-.017f,.039f,.064f,.137f,.80f);
            a.Hull("F75636",.022f,.017f,.064f,.137f,1);
            a.Hull("FFCC77",.039f,.006f,.060f,.128f,1);
            a.Block("FEF6D8",0,.071f,0,.075f,.055f,.089f,.007f);
            a.Block("13344E",0,.086f,0,.076f,.022f,.092f,.006f);
            for(int i=-1;i<=1;i++)a.Block("FFEFBC",i*.027f,.086f,-.047f,.005f,.025f,.003f);
            a.Block("F65539",0,.106f,0,.092f,.015f,.101f,.006f);
            a.Block("FFB34C",0,.115f,0,.083f,.004f,.094f,.005f);
            a.Round("243F56",-.05f,.045f,0,.017f,.083f);
            a.Round("F96C30",-.05f,.11f,0,.0175f,.023f);
            a.Round("102D42",-.05f,.133f,0,.02f,.009f);
            a.Round("10344A",.036f,.109f,0,.003f,.071f);
            a.Block("FFE99B",.013f,.164f,0,.044f,.022f,.003f);
            a.Block("F26746",-.007f,.164f,0,.012f,.022f,.003f);
            for(int i=-1;i<=1;i++)a.Block("101F37",.065f*i,.028f,-.064f,.027f,.033f,.007f,.003f);
            var ship=game.ship=a.Make(root,"Pilot boat",-.68f,Breakwater.Sea,0);
            game.crates=new GameObject[3];
            for(int i=0;i<3;i++){
                a.Block(i==2?"FFCD4E":"4DE0BA",0,0,0,.035f,.033f,.036f,.003f);
                a.Block("FDE5AE",0,0,0,.008f,.034f,.037f);
                game.crates[i]=a.Make(ship,"Freight "+i,i==2?-.089f:.067f,.062f,i==2?0:(i==0?-.021f:.021f)).gameObject;
            }
            for(int i=0;i<5;i++)a.Block(i%2==1?"B0F4E7":"F5FFEC",-.16f-(i%2)*.04f,.004f,(i-2)*.029f,.072f,.003f,.007f);
            game.foam=a.Make(ship,"Wake");game.foam.gameObject.SetActive(false);
            game.smoke=new Transform[3];
            for(int i=0;i<3;i++)game.smoke[i]=Orb(ship,"Steam "+i,"DEF7E7",-.046f,.143f,0,.016f);
        }
    }
}
