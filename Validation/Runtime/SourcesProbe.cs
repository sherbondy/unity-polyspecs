using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;

namespace PolySpecs.Measurements
{
    public sealed class SourcesProbe : MonoBehaviour
    {
        public NavMeshSurface surface;
        public NavMeshModifier bridge;
        public NavMeshModifierVolume cost;
        public Transform shapes;
        public List<float> values;
        public int phase;
        public bool completed;
        AsyncOperation job;

        void Read(Vector3 p){values.Add(p.x);values.Add(p.y);values.Add(p.z);}
        void Read(bool v)=>values.Add(v?1:0);
        void Collect(NavMeshCollectGeometry kind)
        {
            var sources=new List<NavMeshBuildSource>();
            var markup=new List<NavMeshBuildMarkup>();
            NavMeshBuilder.CollectSources(shapes,-1,kind,3,markup,sources);
            values.Add(sources.Count);
            // Native enumeration order is unspecified. Inspect by name.
            for(int i=0;i<3;i++){
                var label=i==0?"Cube":i==1?"Capsule":"Sphere";
                for(int j=0;j<sources.Count;j++){
                    var item=sources[j];
                    if(item.component.gameObject.name!=label)continue;
                    values.Add((int)item.shape);
                    values.Add(item.area);
                    Read(item.sourceObject!=null);
                    Read(item.size);
                    var m=item.transform;
                    Read(m.MultiplyPoint3x4(Vector3.zero));
                    Read(m.MultiplyVector(Vector3.up));
                    Read(m.MultiplyVector(Vector3.right));
                    Read(m.MultiplyVector(Vector3.forward));
                }
            }
            NavMeshBuilder.CollectSources(new Bounds(new Vector3(0,1,18),new Vector3(6,6,5)),1<<2,kind,2,markup,sources);
            values.Add(sources.Count);
        }
        void Sample(float x,float z)
        {
            var found=NavMesh.SamplePosition(new Vector3(x,0,z),out var hit,.3f,NavMesh.AllAreas);
            Read(found);
            values.Add(found?hit.mask:0);
        }
        void Check()
        {
            var path=new NavMeshPath();
            Read(NavMesh.CalculatePath(new Vector3(-4,0,0),new Vector3(4,0,0),NavMesh.AllAreas,path));
            values.Add((int)path.status);
            Sample(-4,0);Sample(4,0);Sample(0,2.8f);
            Sample(0,-2.5f);Sample(0,-6);Sample(0,7);
        }
        public void Measure()
        {
            values=new List<float>();
            Collect(NavMeshCollectGeometry.RenderMeshes);
            Collect(NavMeshCollectGeometry.PhysicsColliders);
            Read(bridge.AffectsAgentType(surface.agentTypeID));
            Read(cost.AffectsAgentType(surface.agentTypeID));
            values.Add(surface.layerMask.value);
            values.Add((int)surface.collectObjects);
            surface.BuildNavMesh();
            Read(surface.navMeshData!=null);
            Check();
            bridge.ignoreFromBuild=true;
            surface.useGeometry=NavMeshCollectGeometry.PhysicsColliders;
            cost.area=2;
        }
        public void Finish()
        {
            Check();
            surface.RemoveData();
            Sample(-4,0);
            surface.AddData();
            Sample(-4,0);
        }
        void Update()
        {
            if(phase==0){
                Measure();
                job=surface.UpdateNavMesh(surface.navMeshData);
                phase=1;
            }else if(phase==1&&job.isDone){
                completed=job.progress>=1;
                Finish();phase=2;
            }
        }
    }
}
