#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using Unity.AI.Navigation.LowLevel;
using Unity.Collections;
using UnityEngine;
using UnityEngine.AI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // CalculateTriangulation describes connectivity, not the complete
        // surface used by MapLocation and SamplePosition. In particular a
        // Height Mesh changes ground placement without changing node IDs.
        // Encode only nonplanar faces as signed millimetres from the fan.
        int navHeightSamples;
        JArray NavHeightSamples(NavWorld world,NavNode polygon,int agent,int mask,Vector3 a,Vector3 b,Vector3 c)
        {
            var filter = new NavMeshQueryFilter {agentTypeID=agent,areaMask=mask};
            var u=b-a;
            var v=c-a;
            var span=Mathf.Max(u.magnitude,v.magnitude,(b-c).magnitude);
            bool bent=false,ground=false;
            void Read(Vector3 p,out float low,out float foot)
            {
                var projected=world.CreateLocation(p,polygon).position;
                low=projected.y-p.y;
                foot=low;
                if (NavMesh.SamplePosition(projected,out var hit,Mathf.Max(1f,Mathf.Abs(low)+1f),filter))
                {
                    var dx=p.x-hit.position.x;
                    var dz=p.z-hit.position.z;
                    if (dx*dx+dz*dz<.000004f) foot=hit.position.y-p.y;
                }
                if (Mathf.Abs(low)>.0005f) bent=true;
                if (Mathf.Abs(low-foot)>.0005f) ground=true;
            }
            // Probe the interior as well as the edges. A large flat fan
            // may still span an undulation in the underlying voxel field.
            int steps=span>8?8:3;
            for (int j=0;j<=steps&&!bent&&!ground;j++)
                for (int i=0;i<=steps-j&&!bent&&!ground;i++)
                    Read(a+(u*i+v*j)/steps,out _,out _);
            if (!bent&&!ground) return null;
            int n=2;
            while(n<64 && span>n*(ground ? .07f : .20f)) n*=2;
            int count=(n+1)*(n+2)/2;
            if (navHeightSamples>2097152-count)
                throw new NotSupportedException("Navigation height data exceeds 2,097,152 samples. Split the scene or reduce the bake bounds.");
            navHeightSamples+=count;
            var lower=new byte[1+count*2];
            var upper=new byte[lower.Length];
            lower[0]=upper[0]=(byte)n;
            int k=1;
            void Write(byte[] bytes,float value)
            {
                if (!float.IsFinite(value) || Mathf.Abs(value)>32.767f)
                    throw new NotSupportedException("A navigation detail sample exceeds the signed height range.");
                int q=Mathf.RoundToInt(value*1000);
                bytes[k]=unchecked((byte)q);
                bytes[k+1]=unchecked((byte)(q>>8));
            }
            for (int j=0;j<=n;j++)
                for (int i=0;i<=n-j;i++)
                {
                    Read(a+(u*i+v*j)/n,out var low,out var foot);
                    Write(lower,low);
                    Write(upper,foot);
                    k+=2;
                }
            return new JArray(bent?Convert.ToBase64String(lower):"",ground?Convert.ToBase64String(upper):"");
        }

        // Query the isolated, temporarily registered asset before removing it.
        // Node handles are process-local. Carry dense polygon indices and
        // link endpoints through the build, never native references.
        void CaptureNavPolygons(JObject mesh,NavMeshTriangulation t,NavMeshDataInstance instance,
            Vector3 offset,float threshold,int agent)
        {
            using var world = NavWorld.GetDefaultWorld();
            int count = instance.valid ? world.GetGeneratedLinksCount(instance) : 0;
            if (count < 0 || count > 4096)
                throw new NotSupportedException("A navigation asset exceeds 4,096 generated links.");
            if (t.indices.Length!=0)
            {
                var groups = new JArray();
                var patches = new JObject();
                var ids = new Dictionary<NavNode,int>();
                int missed = 0;
                for (int i=0; i<t.indices.Length; i+=3)
                {
                    var a = t.vertices[t.indices[i]];
                    if (a.y < threshold) continue;
                    var b = t.vertices[t.indices[i+1]];
                    var c = t.vertices[t.indices[i+2]];
                    var center = a + ((b-a)+(c-a))/3;
                    var mask = 1<<t.areas[i/3];
                    var search = Mathf.Max(.5f,Mathf.Max((a-b).magnitude,(a-c).magnitude));
                    var at = world.MapLocation(center,new Vector3(.002f,search,.002f),agent,mask);
                    if (!world.IsValid(at) || world.GetNodeType(at.node)!=NavNodeType.Polygon ||
                        Mathf.Abs(at.position.x-center.x)>.002f || Mathf.Abs(at.position.z-center.z)>.002f)
                    {
                        // Keep unidentified triangles as separate cells.
                        groups.Add(-1-missed++);
                        continue;
                    }
                    if (!ids.TryGetValue(at.node,out int id)) ids.Add(at.node,id=ids.Count);
                    var samples=NavHeightSamples(world,at.node,agent,mask,a,b,c);
                    if (samples!=null) patches[groups.Count.ToString(System.Globalization.CultureInfo.InvariantCulture)]=samples;
                    groups.Add(id);
                }
                if (missed!=0)
                    report.Warn("PS176",report.scene,missed+" navigation triangles could not be grouped into their original polygons.");
                mesh["polygons"] = groups;
                if (patches.Count!=0) mesh["heightSamples"]=patches;
            }
            if (count==0) return;
            var links = new JArray();
            using var list = new NativeArray<NavNode>(count,Allocator.TempJob);
            using var vertices = new NativeArray<Vector3>(8,Allocator.TempJob);
            using var neighbors = new NativeArray<NavNode>(64,Allocator.TempJob);
            using var edges = new NativeArray<byte>(64,Allocator.TempJob);
            if (world.GetGeneratedLinkNodes(instance,list)!=count)
                throw new NotSupportedException("Could not collect every generated navigation link.");
            for (int k=0; k<count; k++)
            {
                var node=list[k];
                var status=world.GetEdgesAndNeighbors(node,vertices,neighbors,edges,out int nv,out int nn);
                if (status!=NavQueryStatus.Success || nv!=2 || nn<=0 ||
                    world.GetNodeType(node)!=NavNodeType.Link)
                    throw new NotSupportedException("Generated navigation link has unavailable or ambiguous geometry.");
                bool first=false,second=false;
                for (int i=0; i<nn; i++)
                {
                    first |= edges[i]==0;
                    second |= edges[i]==1;
                }
                if (!first && !second)
                    throw new NotSupportedException("Generated navigation link direction is unavailable.");
                var start=vertices[first&&!second?1:0]-offset;
                var end=vertices[first&&!second?0:1]-offset;
                links.Add(new JObject {
                    {"start",V(start)},{"end",V(end)},{"both",first&&second},
                    {"area",world.GetAreaIndexForNode(node)}
                });
            }
            mesh["generatedLinks"]=links;
        }
    }
}
#endif
