using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;

namespace PolySpecs.Measurements
{
    public sealed class NavProbe : MonoBehaviour
    {
        public NavMeshSurface surface;
        public NavMeshData bake;
        public List<float> results;
        public int phase;

        void Add(bool b)=>results.Add(b?1:0);
        void Add(float f)=>results.Add(float.IsFinite(f)?f:-9000f);
        void Add(Vector3 p){Add(p.x);Add(p.y);Add(p.z);}
        void Add(NavMeshHit h)
        {
            Add(h.hit);Add(h.mask);Add(h.position);Add(h.normal);Add(h.distance);
        }
        void Add(NavMeshPath path)
        {
            Add((int)path.status);
            var points=path.corners;
            Add(points.Length);
            for(int i=0;i<points.Length;i++)Add(points[i]);
            var buffer=new Vector3[12];
            int written=path.GetCornersNonAlloc(buffer);
            Add(written);
            for(int i=0;i<written;i++)Add(buffer[i]);
            if(points.Length>0)points[0]=Vector3.down*25;
            path.ClearCorners();
            Add((int)path.status);Add(path.corners.Length);
        }
        static Vector3 P(float x,float z,float y=0)=>new Vector3(x,y,z);
        void Query(Vector3 from,Vector3 to,int layer)
        {
            var path=new NavMeshPath();
            Add(NavMesh.CalculatePath(from,to,layer,path));
            Add(path);
            Add(NavMesh.Raycast(from,to,out var ray,layer));Add(ray);
            Add(NavMesh.FindClosestEdge(from,out var edge,layer));Add(edge);
            Add(NavMesh.SamplePosition(from,out var sample,1,layer));Add(sample);
        }
        public void Measure()
        {
            results=new List<float>();
            var a=P(-4,0);var b=P(4,0);var c=P(-4,-7);
            Add(surface!=null);Add(bake!=null);Add(surface.navMeshData==bake);
            Add(surface.agentTypeID);
            Add(bake.sourceBounds.size);Add(bake.sourceBounds.center);
            Add(NavMesh.GetAreaFromName("Walkable"));Add(NavMesh.GetAreaFromName("Jump"));Add(NavMesh.GetAreaFromName("Unknown area"));
            Add(NavMesh.GetAreaCost(0));Add(NavMesh.GetAreaCost(2));
            var t=NavMesh.CalculateTriangulation();
            Add(t.vertices.Length);Add(t.indices.Length);Add(t.areas.Length);
            var settings=NavMesh.GetSettingsByID(surface.agentTypeID);
            Add(settings.agentHeight);Add(settings.agentRadius);Add(settings.agentClimb);
            Add(settings.agentSlope);Add(settings.voxelSize);Add(settings.tileSize);
            Query(a,b,-1);Query(b,a,-1);Query(a,a,-1);
            Query(P(-4,0,1.05f),P(-4,1),-1);
            Query(P(-5.5f,0),b,-1);
            Query(P(0,0),a,-1);
            Query(a,c,-1);Query(c,a,-1);
            Query(a,P(8,5),-1);Query(a,b,2);
            Query(P(-4,2.8f),P(4,2.8f),-1);
            var f=new NavMeshQueryFilter{agentTypeID=surface.agentTypeID,areaMask=NavMesh.AllAreas};
            Add(f.areaMask);Add(f.agentTypeID);Add(f.GetAreaCost(0));Add(f.GetAreaCost(2));
            f.SetAreaCost(2,5);Add(f.GetAreaCost(2));
            var p=new NavMeshPath();
            Add(NavMesh.CalculatePath(a,b,f,p));Add(p);
            Add(NavMesh.FindClosestEdge(b,out var edge,f));Add(edge);
            Add(NavMesh.SamplePosition(b,out var sample,1,f));Add(sample);
            Add(NavMesh.Raycast(a,b,out var ray,f));Add(ray);
            var data=new NavMeshLinkData{agentTypeID=surface.agentTypeID,startPosition=P(-4,-2.8f),endPosition=P(-4,-6.5f),
                width=0,area=2,bidirectional=false,costModifier=-1};
            var link=NavMesh.AddLink(data);
            Add(link.valid);Add(NavMesh.IsLinkActive(link));
            NavMesh.SetLinkOwner(link,surface);
            Add(NavMesh.GetLinkOwner(link)==surface);
            Add(NavMesh.CalculatePath(a,c,-1,p));Add(p);
            Add(NavMesh.CalculatePath(c,a,-1,p));Add(p);
            Add(NavMesh.CalculatePath(a,c,1,p));Add(p);
            NavMesh.SetLinkActive(link,false);
            Add(NavMesh.IsLinkActive(link));
            Add(NavMesh.CalculatePath(a,c,-1,p));Add(p);
            NavMesh.RemoveLink(link);
            Add(link.valid);
            data.width=1.6f;
            data.bidirectional=true;
            link=NavMesh.AddLink(data);
            Add(link.valid);
            Add(NavMesh.CalculatePath(P(-3.65f,-1),P(-3.65f,-7),-1,p));Add(p);
            Add(NavMesh.CalculatePath(P(-3.65f,-1),P(-4.35f,-7),-1,p));Add(p);
            Add(NavMesh.CalculatePath(P(-4.35f,-7),P(-3.65f,-1),-1,p));Add(p);
            NavMesh.RemoveLink(link);
            var other=NavMesh.AddNavMeshData(bake,P(21,1),Quaternion.identity);
            Add(other.valid);other.owner=surface;Add(other.owner==surface);
            Add(NavMesh.SamplePosition(P(17,1),out var extra,1,-1));Add(extra);
            Add(NavMesh.CalculatePath(P(17,1),P(25,1),-1,p));Add(p);
            other.Remove();Add(other.valid);
            Add(NavMesh.SamplePosition(P(17,1),out extra,1,-1));Add(extra);
        }
        void Update()
        {
            if(phase!=0)return;
            Measure();
            phase=1;
        }
    }
}
