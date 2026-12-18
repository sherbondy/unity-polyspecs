using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // Draw the background with a single mesh. The small palette is sampled
        // at texel centres, so each silhouette needs no texture of its own.
        sealed class PanelArt
        {
            readonly List<Vector3> points=new List<Vector3>();
            readonly List<Vector2> uv=new List<Vector2>();
            readonly List<int> triangles=new List<int>();
            readonly List<string> swatches=new List<string>();
            public void Panel(string tint,float x,float y,float z,float width,float height,float radius=0,float angle=0)
            {
                int color=swatches.IndexOf(tint);
                if(color<0){color=swatches.Count;swatches.Add(tint);}
                if(color>=64)throw new System.InvalidOperationException("Panel palette full");
                float w=width*.5f,h=height*.5f;
                int start=points.Count,steps=radius>0?7:1;
                var rot=Quaternion.Euler(0,0,angle);
                void Point(float u,float v){
                    points.Add(new Vector3(x,y,z)+rot*new Vector3(u,v,0));
                    uv.Add(new Vector2((color+.5f)/64,.5f));
                }
                Point(0,0);
                for(int i=0;i<4*steps;i++){
                    int corner=i/steps;
                    float a=(corner+(steps==1?0:(i%steps)/(float)(steps-1)))*Mathf.PI*.5f;
                    Point((corner==0||corner==3?w-radius:radius-w)+Mathf.Cos(a)*radius,
                        (corner<2?h-radius:radius-h)+Mathf.Sin(a)*radius);
                    triangles.Add(start);triangles.Add(start+1+(i+1)%(4*steps));triangles.Add(start+1+i);
                }
            }
            public Mesh Solid(string file)
            {
                var mesh=new Mesh{name=file};
                mesh.SetVertices(points);mesh.SetTriangles(triangles,0);
                mesh.RecalculateBounds();mesh.RecalculateNormals();
                AssetDatabase.CreateAsset(mesh,dir+"/"+file+".asset");
                return mesh;
            }
            public void Finish(Transform parent,string file="Harbour",string title="Night port",string palette="Quay palette",string group="Illustrated harbour")
            {
                string basePath=dir+"/"+file;
                var tex=new Texture2D(64,2,TextureFormat.RGBA32,false){name=palette,filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
                for(int i=0;i<swatches.Count;i++)for(int j=0;j<2;j++)tex.SetPixel(i,j,C(swatches[i]));
                tex.Apply();
                var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")??Shader.Find("Unlit/Texture")){name="Dusk",mainTexture=tex};
                var mesh=new Mesh{name=title};
                mesh.SetVertices(points);mesh.SetUVs(0,uv);mesh.SetTriangles(triangles,0);
                mesh.RecalculateBounds();mesh.RecalculateNormals();
                AssetDatabase.CreateAsset(tex,basePath+"Palette.asset");
                AssetDatabase.CreateAsset(mat,basePath+".mat");
                AssetDatabase.CreateAsset(mesh,basePath+".asset");
                var scenery=Group(group,parent).gameObject;
                scenery.AddComponent<MeshFilter>().sharedMesh=mesh;
                scenery.AddComponent<MeshRenderer>().sharedMaterial=mat;
            }
        }
    }
}
