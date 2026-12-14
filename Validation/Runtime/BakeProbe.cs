using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

namespace PolySpecs.Measurements
{
    public sealed class BakeProbe : MonoBehaviour
    {
        public Transform sourceRoot, bridge;
        public int phase;
        public List<float> values;
        public bool changed, completed;
        public float runTime;
        NavMeshBuildSettings config;
        NavMeshData data;
        public NavMeshData clipped;
        NavMeshDataInstance instance;
        Bounds bounds;
        List<NavMeshBuildSource> sources;
        AsyncOperation job;

        void Read(Vector3 p){values.Add(p.x);values.Add(p.y);values.Add(p.z);}
        void Read(bool v)=>values.Add(v?1:0);
        void Route()
        {
            var start=new Vector3(-4,0,0);var end=new Vector3(4,0,0);
            var route=new NavMeshPath();
            Read(NavMesh.CalculatePath(start,end,NavMesh.AllAreas,route));
            values.Add((int)route.status);
            Read(NavMesh.Raycast(start,end,out var hit,NavMesh.AllAreas));
            Read(hit.position);Read(hit.normal);values.Add(hit.distance);
            for(int i=0;i<=8;i++){
                var point=new Vector3(i-4,0,2.75f);
                var exists=NavMesh.SamplePosition(point,out var floor,.2f,NavMesh.AllAreas);
                Read(exists);
                if(exists){values.Add(floor.position.y);values.Add(floor.mask);}
            }
        }
        void Collect(bool include)
        {
            var markups=new List<NavMeshBuildMarkup>();
            var m=new NavMeshBuildMarkup{root=bridge,ignoreFromBuild=!include,applyToChildren=true};
            markups.Add(m);
            NavMeshBuilder.CollectSources(sourceRoot,-1,NavMeshCollectGeometry.PhysicsColliders,0,markups,sources);
            values.Add(sources.Count);
            float width=0;
            for(int i=0;i<sources.Count;i++){
                var piece=sources[i];
                width+=piece.size.x;
                Read(piece.component!=null);
                values.Add((int)piece.shape);
            }
            values.Add(width);
        }
        void Limit()
        {
            var broad=new List<NavMeshBuildSource>();
            broad.Add(new NavMeshBuildSource{shape=NavMeshBuildSourceShape.Box,
                transform=Matrix4x4.Translate(new Vector3(0,-.05f,0)),size=new Vector3(40,.1f,40)});
            var clip=new Bounds(Vector3.zero,new Vector3(4.5f,4,4.5f));
            clipped=NavMeshBuilder.BuildNavMeshData(config,broad,clip,Vector3.zero,Quaternion.identity);
            instance=NavMesh.AddNavMeshData(clipped);
            Read(instance.valid);
            Read(NavMesh.Raycast(Vector3.zero,Vector3.right*12,out var edge,NavMesh.AllAreas));
            Read(edge.position);
            Read(NavMesh.SamplePosition(Vector3.right*4,out var off,.5f,NavMesh.AllAreas));
            instance.Remove();
        }
        public void Measure()
        {
            values=new List<float>();
            bounds=new Bounds(Vector3.zero,new Vector3(32,8,24));
            config=NavMesh.GetSettingsByIndex(0);
            config.overrideTileSize=true;config.tileSize=128;
            config.overrideVoxelSize=true;config.voxelSize=.1f;
            sources=new List<NavMeshBuildSource>();
            Limit();
            Collect(true);
            data=NavMeshBuilder.BuildNavMeshData(config,sources,bounds,Vector3.zero,Quaternion.identity);
            Read(data!=null);
            instance=NavMesh.AddNavMeshData(data);
            Read(instance.valid);
            Route();
            Collect(false);
            changed=NavMeshBuilder.UpdateNavMeshData(data,config,sources,bounds);
            Read(changed);
            Route();
            Collect(true);
        }
        public void Finish()
        {
            Route();
            instance.Remove();
            Read(instance.valid);
        }
        public void FinishInEditor()
        {
            NavMeshBuilder.UpdateNavMeshData(data,config,sources,bounds);
            Finish();
        }
        public NavMeshData Bake=>data;
        void Update()
        {
            runTime+=Time.deltaTime;
            if(phase==0){
                Measure();
                job=NavMeshBuilder.UpdateNavMeshDataAsync(data,config,sources,bounds);
                phase=1;
            }
            else if(phase==1&&job.isDone){
                completed=job.progress>=1;
                Finish();phase=2;
            }
        }
    }
}
