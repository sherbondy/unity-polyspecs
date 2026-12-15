using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // A single, editable skinned mesh per walker. Each panel belongs to a
        // joint. Rounded elbows and knee bearings bridge the rigid segments.
        static void StrideShell(Transform root,Dictionary<string,Transform> joints,string name,bool tall)
        {
            var bones=joints.Values.ToList();
            var vertices=new List<Vector3>();
            var weights=new List<BoneWeight>();
            var polygons=new[]{new List<int>(),new List<int>(),new List<int>(),new List<int>()};
            const int dark=0,light=1,paint=2,glow=3;
            void Panel(string joint,int color,Vector3 a,Vector3 b,float r,float tip,float depth=1)
            {
                var node=joints[joint];int index=bones.IndexOf(node);
                var axis=(b-a).normalized;
                var along=Vector3.Cross(axis,Mathf.Abs(axis.z)>.9f?Vector3.up:Vector3.forward).normalized;
                var across=Vector3.Cross(along,axis)*depth;
                int first=vertices.Count;
                const int count=10;
                void Ring(Vector3 centre,float radius){
                    for(int i=0;i<count;i++){
                        float angle=(i+.5f)*Mathf.PI*2/count;
                        var point=centre+radius*(Mathf.Cos(angle)*along+Mathf.Sin(angle)*across);
                        vertices.Add(root.InverseTransformPoint(node.TransformPoint(point)));
                        weights.Add(new BoneWeight{boneIndex0=index,weight0=1});
                    }
                }
                Ring(a-axis*r*.38f,r*.58f);Ring(a,r);
                Ring(b,tip);Ring(b+axis*tip*.38f,tip*.58f);
                var tris=polygons[color];
                for(int k=0;k<3;k++)for(int i=0;i<count;i++){
                    int p=first+k*count+i,n=first+k*count+(i+1)%count;
                    tris.AddRange(new[]{p,p+count,n+count,p,n+count,n});
                }
                int end=first+count*3;
                for(int i=1;i<count-1;i++)tris.AddRange(new[]{first,first+i,first+i+1,end,end+i+1,end+i});
            }
            void Vertical(string joint,int color,float from,float to,float r,float tip,float depth,float z=0){
                Panel(joint,color,new Vector3(0,from,z),new Vector3(0,to,z),r,tip,depth);
            }
            Vertical("Hips",dark,-.082f,.058f,.156f,.164f,.74f);
            Vertical("Hips",paint,.044f,.077f,.166f,.162f,.77f);
            Vertical("Spine",dark,-.095f,.064f,.12f,.131f,.68f);
            Vertical("Spine",light,-.04f,.129f,.137f,.169f,.70f);
            Vertical("Chest",paint,-.049f,.12f,.175f,.21f,.68f);
            Vertical("Chest",glow,.04f,.07f,.089f,.089f,.22f,.117f);
            Vertical("Neck",dark,-.033f,.112f,.079f,.082f,1);
            Vertical("Head",light,-.088f,.085f,.153f,.165f,.95f);
            Vertical("Head",dark,-.042f,.039f,.151f,.157f,.83f,.063f);
            Vertical("Head",paint,.076f,.12f,.167f,.12f,.99f);
            foreach(string side in new[]{"Left","Right"}){
                float x=side=="Left"?-1:1;
                Vector3 eye=new Vector3(x*.052f,-.011f,.181f);
                Panel("Head",glow,eye,eye+Vector3.up*.034f,.016f,.016f);
                Vector3 ear=new Vector3(x*.15f,0,0);
                Panel("Head",paint,ear,ear+Vector3.right*x*.032f,.058f,.049f);
                string upper=side+"UpperArm",lower=side+"LowerArm",hand=side+"Hand";
                Vector3 arm=joints[lower].localPosition,forearm=joints[hand].localPosition;
                Panel(upper,dark,Vector3.zero,arm,.071f,.052f);
                Panel(upper,light,arm*.035f,arm*.61f,.086f,.071f);
                Panel(lower,paint,forearm*.14f,forearm*.88f,.078f,.056f);
                Panel(hand,dark,new Vector3(-.02f*x,0,0),new Vector3(.092f*x,0,0),.052f,.051f);
                string thigh=side+"UpperLeg",shin=side+"LowerLeg",foot=side+"Foot";
                Vector3 knee=joints[shin].localPosition,ankle=joints[foot].localPosition;
                Panel(thigh,dark,Vector3.zero,knee,.083f,.063f);
                Panel(thigh,light,knee*.17f,knee*.82f,.09f,.07f);
                Panel(shin,dark,ankle*-.034f,ankle,.067f,.052f);
                Panel(shin,paint,ankle*.19f,ankle*.75f,.076f,.055f);
                Panel(shin,glow,ankle*.735f,ankle*.79f,.055f,.053f);
                Panel(foot,light,new Vector3(0,-.012f,-.04f),new Vector3(0,-.033f,.125f),.065f,.069f,.60f);
                Panel(foot,dark,new Vector3(0,-.071f,-.043f),new Vector3(0,-.071f,.139f),.068f,.072f,.19f);
            }
            var mesh=new Mesh{name=name+" shell"};
            mesh.SetVertices(vertices);
            mesh.boneWeights=weights.ToArray();
            mesh.bindposes=bones.Select(b=>b.worldToLocalMatrix*root.localToWorldMatrix).ToArray();
            mesh.subMeshCount=polygons.Length;
            for(int i=0;i<polygons.Length;i++)mesh.SetTriangles(polygons[i],i);
            mesh.RecalculateNormals();mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh,dir+"/"+mesh.name+".asset");
            var renderer=Group(name+" shell",root).gameObject.AddComponent<SkinnedMeshRenderer>();
            renderer.sharedMesh=mesh;renderer.bones=bones.ToArray();
            renderer.rootBone=joints["Hips"];renderer.updateWhenOffscreen=true;
            renderer.sharedMaterials=new[]{Paint("15273F",true),Paint("F5FCFF",true),
                Paint(tall?"FFAD37":"27E0BD"),Paint("C6FFFF")};
        }
    }
}
