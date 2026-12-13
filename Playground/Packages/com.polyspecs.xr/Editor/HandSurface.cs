using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.XR.Editor
{
    // An original closed glove surface. Mesh extraction runs at authoring
    // time only. The Lens uses a regular four-weight GPU skin per hand.
    internal sealed class HandSurface
    {
        // Dimensions in mm. Leave one full exterior cell around the shape.
        const float Step=3.35f;
        const int Nx=48,Ny=23,Nz=71;
        static readonly Vector3 Start=new Vector3(-62,-48,-32);
        readonly float[] field=new float[Nx*Ny*Nz];
        readonly int[] cells=new int[Nx*Ny*Nz];
        readonly List<Vector3> vertices=new List<Vector3>();
        readonly List<int> triangles=new List<int>();
        readonly Vector3[] points=new Vector3[26];
        readonly float[] influence=new float[26];
        readonly int[] order=new int[4];
        readonly float[] mass=new float[4];
        static readonly int[] stride={1,Nx,Nx*Ny};
        static readonly int[] corners={0,1,Nx,Nx+1,Nx*Ny,Nx*Ny+1,Nx*Ny+Nx,Nx*Ny+Nx+1};
        static readonly int[] edges={0,1,2,3,4,5,6,7,0,2,1,3,4,6,5,7,0,4,1,5,2,6,3,7};
        static readonly float[] radii={
            14,13,13,10.3f,9.1f,8.3f,
            12,9.7f,8.5f,7.8f,7.1f,
            12,10,8.8f,8.1f,7.4f,
            12,9.3f,8.1f,7.6f,6.9f,
            11,8.2f,7.3f,6.7f,6.2f
        };

        static float Union(float a,float b,float blend)
        {
            float t=Mathf.Clamp01(.5f+.5f*(a-b)/blend);
            return Mathf.Lerp(a,b,t)-blend*t*(1-t);
        }
        static float Oval(Vector3 p,float x,float y,float z)
        {
            p.x/=x;p.y/=y;p.z/=z;
            return (p.magnitude-1)*y;
        }
        static float Segment(Vector3 p,Vector3 a,Vector3 b,float start,float end)
        {
            var d=b-a;
            float t=Mathf.Clamp01(Vector3.Dot(p-a,d)/d.sqrMagnitude);
            return (p-(a+d*t)).magnitude-Mathf.Lerp(start,end,t);
        }
        float Evaluate(Vector3 p,bool weights=false)
        {
            float z=Mathf.Clamp(p.z,-14,28);
            float wrist=Oval(p-new Vector3(-1,-1,z),27+(z+14)*.08f,15,12);
            wrist=Mathf.Max(wrist,-19-p.z);
            float palm=Oval(p-new Vector3(-3,-4,46),36,13.8f,46);
            float d=Union(wrist,palm,8);
            if(weights){influence[0]=wrist;influence[1]=palm;}
            // Thenar pad bridges the wrist and the base of the thumb.
            float pad=Segment(p,new Vector3(12,-4,15),new Vector3(29,-10,43),14,15);
            d=Union(d,pad,6);
            for(int f=0;f<5;f++){
                int first=f==0?2:f*5+1,last=(f+1)*5;
                float finger=1000;
                for(int k=first;k<last;k++){
                    var b=points[k+1];
                    if(k+1==last)b+=(points[k]-b).normalized*(radii[last]*.76f);
                    float dist=Segment(p,points[k],b,radii[k],radii[k+1]);
                    finger=Union(finger,dist,2);
                    if(weights)influence[k]=k==2?Mathf.Min(dist,pad):dist;
                }
                if(weights)influence[last]=(p-points[last]).magnitude-1;
                // Join only the palm and webs. Leave independent finger
                // surfaces above each knuckle even when the gap is small.
                d=Union(d,finger,Mathf.Lerp(7,.55f,Mathf.InverseLerp(f==0?38:70,f==0?61:98,p.z)));
            }
            return d;
        }

        BoneWeight Skin(Vector3 p)
        {
            Evaluate(p,true);
            for(int i=0;i<4;i++){mass[i]=float.PositiveInfinity;order[i]=0;}
            for(int i=0;i<26;i++){
                float d=influence[i];
                if(d>=mass[3])continue;
                int k=3;
                while(k>0&&d<mass[k-1]){mass[k]=mass[k-1];order[k]=order[k-1];k--;}
                mass[k]=d;order[k]=i;
            }
            // Compact support prevents a neighbouring finger from pulling
            // the skin across a gap. Cross-fade only along the same digit.
            int closest=order[0];
            float falloff=closest<=1||closest%5==1?12:7;
            float sum=0,nearest=mass[0];
            for(int i=0;i<4;i++){
                int k=order[i];
                bool web=closest<2||k<2||closest%5==1||k%5==1;
                float a=web||(closest-1)/5==(k-1)/5?Mathf.Clamp01(1-(mass[i]-nearest)/falloff):0;
                mass[i]=a*a;sum+=mass[i];
            }
            return new BoneWeight{
                boneIndex0=order[0],boneIndex1=order[1],boneIndex2=order[2],boneIndex3=order[3],
                weight0=mass[0]/sum,weight1=mass[1]/sum,weight2=mass[2]/sum,weight3=mass[3]/sum
            };
        }
        static int Index(int x,int y,int z)=>x+Nx*(y+Ny*z);
        static Vector3 Corner(int k)=>new Vector3(k&1,(k>>1)&1,k>>2);
        void Extract()
        {
            for(int z=0;z<Nz;z++)for(int y=0;y<Ny;y++)for(int x=0;x<Nx;x++){
                float value=Evaluate(Start+new Vector3(x,y,z)*Step);
                if(value<=0&&(x==0||x==Nx-1||y==0||y==Ny-1||z==0||z==Nz-1))
                    throw new InvalidOperationException("Hand surface exceeds extraction volume.");
                field[Index(x,y,z)]=value;
            }
            // Surface nets. One vertex per crossing cell, at the mean
            // edge intersection. Each crossing grid edge gives one quad.
            for(int z=0;z<Nz-1;z++)for(int y=0;y<Ny-1;y++)for(int x=0;x<Nx-1;x++){
                int n=Index(x,y,z),bits=0;
                for(int k=0;k<8;k++)if(field[n+corners[k]]<0)bits|=1<<k;
                if(bits==0||bits==255)continue;
                var sum=Vector3.zero;
                int count=0;
                for(int k=0;k<edges.Length;k+=2){
                    int a=edges[k],b=edges[k+1];
                    if(((bits>>a)&1)==((bits>>b)&1))continue;
                    float u=field[n+corners[a]],v=field[n+corners[b]];
                    sum+=Vector3.Lerp(Corner(a),Corner(b),u/(u-v));
                    count++;
                }
                int id=cells[n]=vertices.Count;
                vertices.Add(Start+(new Vector3(x,y,z)+sum/count)*Step);
                for(int axis=0;axis<3;axis++){
                    if((field[n]<0)==(field[n+stride[axis]]<0))continue;
                    int u=stride[(axis+1)%3],v=stride[(axis+2)%3];
                    if(field[n]>0)(u,v)=(v,u);
                    int a=id,b=cells[n-u],c=cells[n-u-v],d=cells[n-v];
                    if((vertices[a]-vertices[c]).sqrMagnitude>(vertices[b]-vertices[d]).sqrMagnitude)
                        (a,b,c,d)=(b,c,d,a);
                    triangles.Add(a);triangles.Add(b);triangles.Add(c);
                    triangles.Add(a);triangles.Add(c);triangles.Add(d);
                }
            }
            var counts=new int[vertices.Count];var sums=new Vector3[vertices.Count];
            for(int k=0;k<triangles.Count;k+=3)for(int j=0;j<3;j++){
                int i=triangles[k+j];sums[i]+=vertices[triangles[k+(j+1)%3]];counts[i]++;
            }
            for(int i=0;i<vertices.Count;i++)vertices[i]=Vector3.Lerp(vertices[i],sums[i]/counts[i],.42f);
        }

        internal Mesh Build(Pose[] frame,bool left,float units,Matrix4x4[] bindposes)
        {
            for(int i=0;i<26;i++){
                points[i]=frame[i].position*1000;
                if(!left)points[i].x=-points[i].x;
            }
            Extract();
            var mesh=new Mesh{name=(left?"Left":"Right")+" hand"};
            var weights=new BoneWeight[vertices.Count];
            var uv=new Vector2[vertices.Count];
            for(int i=0;i<vertices.Count;i++){
                var p=vertices[i];
                weights[i]=Skin(p);
                uv[i]=new Vector2((p.x+60)/160,(p.z+25)/225);
                if(!left)p.x=-p.x;
                vertices[i]=p*(units*.001f);
            }
            if(!left)for(int k=0;k<triangles.Count;k+=3)
                (triangles[k+1],triangles[k+2])=(triangles[k+2],triangles[k+1]);
            mesh.SetVertices(vertices);mesh.uv=uv;mesh.SetTriangles(triangles,0);
            mesh.bindposes=bindposes;mesh.boneWeights=weights;
            mesh.RecalculateBounds();mesh.RecalculateNormals();
            return mesh;
        }
    }
}
