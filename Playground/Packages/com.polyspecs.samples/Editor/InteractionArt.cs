using UnityEngine;
using UnityEditor;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // Keep hover and pressed meshes separate from target geometry. Their animation
        // cannot move the collider and cause repeated contact at the touch boundary.
        static XRSimpleInteractable FocusButton(XRSimpleInteractable target,TextMesh text,string accent)
        {
            var box=target.GetComponent<BoxCollider>();
            var feedback=target.gameObject.AddComponent<SpecsFocus>();
            feedback.target=target;feedback.caption=text;
            float width=box.size.x,height=box.size.y;
            GameObject Frame(string name,string color,float thickness)
            {
                var t=Group(name,target.transform,0,0,-box.size.z*.5f+.002f);
                string id="Frame_"+Mathf.RoundToInt(width*10000)+"_"+Mathf.RoundToInt(height*10000)+"_"+Mathf.RoundToInt(thickness*10000);
                string path=dir+"/"+id+".asset";
                var mesh=AssetDatabase.LoadAssetAtPath<Mesh>(path);
                if(!mesh){
                    mesh=new Mesh{name=id};
                    const int perCorner=9,count=perCorner*4;
                    var vertices=new Vector3[2*count];
                    var triangles=new int[count*6];
                    float radius=height*.31f;
                    for(int j=0;j<count;j++){
                        int quadrant=j/perCorner;
                        float angle=(quadrant+(j%perCorner)/(float)(perCorner-1))*Mathf.PI*.5f;
                        var center=new Vector3((width*.5f-radius)*(quadrant==0||quadrant==3?1:-1),
                            (height*.5f-radius)*(quadrant<2?1:-1),0);
                        var unit=new Vector3(Mathf.Cos(angle),Mathf.Sin(angle),0);
                        int i=j*2,k=j*6,next=(i+2)%(count*2);
                        vertices[i]=center+unit*(radius-thickness);vertices[i+1]=center+unit*radius;
                        triangles[k]=i;triangles[k+1]=next;triangles[k+2]=i+1;
                        triangles[k+3]=i+1;triangles[k+4]=next;triangles[k+5]=next+1;
                    }
                    mesh.vertices=vertices;mesh.triangles=triangles;mesh.RecalculateNormals();mesh.RecalculateBounds();
                    AssetDatabase.CreateAsset(mesh,path);
                }
                t.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                t.gameObject.AddComponent<MeshRenderer>().sharedMaterial=Paint(color);
                t.gameObject.SetActive(false);
                return t.gameObject;
            }
            float scale=height>.2f?height/.112f:1;
            feedback.hoverArt=Frame("Hover frame",accent,.006f*scale);
            feedback.pressedArt=Frame("Contact frame",Gold,.011f*scale);
            return target;
        }
        static SpecsGesture VictorySign(Transform root)
        {
            var gesture=root.gameObject.AddComponent<SpecsGesture>();
            gesture.includeKnuckles=true;gesture.tolerance=.36f;
            gesture.holdSeconds=.21f;gesture.releaseSeconds=.25f;gesture.dropoutSeconds=.075f;
            return gesture;
        }
    }
}
