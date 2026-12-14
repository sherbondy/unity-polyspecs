using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

namespace PolySpecs.Measurements
{
    public sealed class RidgeProbe:MonoBehaviour
    {
        public Terrain ground;
        public Rigidbody ball;
        public List<float> observations;
        public NavMeshData route;
        public int phase;
        public float initial;
        public bool ready;

        void Record(bool b){observations.Add(b?1:0);}
        void Collect(NavMeshCollectGeometry kind,List<NavMeshBuildSource> list)
        {
            var marks=new List<NavMeshBuildMarkup>();
            NavMeshBuilder.CollectSources(ground.transform,1<<28,kind,0,marks,list);
            observations.Add(list.Count);
            if(list.Count==1){
                var source=list[0];
                Record(source.component==ground);
                Record(source.sourceObject==ground.terrainData);
                Record(source.shape==NavMeshBuildSourceShape.Terrain);
                Record(source.size==Vector3.zero);
                Record(source.transform.MultiplyPoint3x4(Vector3.zero)==ground.GetPosition());
            }
        }
        void Measure()
        {
            var td=ground.terrainData;
            var inputs=new List<NavMeshBuildSource>();
            Collect(NavMeshCollectGeometry.RenderMeshes,inputs);
            Collect(NavMeshCollectGeometry.PhysicsColliders,inputs);
            var config=NavMesh.GetSettingsByIndex(0);
            config.overrideTileSize=true;config.tileSize=128;
            config.overrideVoxelSize=true;config.voxelSize=.125f;
            var area=new Bounds(new Vector3(0,1,0),new Vector3(18,5,18));
            route=NavMeshBuilder.BuildNavMeshData(config,inputs,area,Vector3.zero,Quaternion.identity);
            var entry=NavMesh.AddNavMeshData(route);
            try{
                Record(entry.valid);
                var start=new Vector3(-4,.5f,0);
                var end=new Vector3(4,.5f,0);
                var path=new NavMeshPath();
                Record(NavMesh.CalculatePath(start,end,NavMesh.AllAreas,path));
                observations.Add((int)path.status);
                Record(NavMesh.Raycast(start,end,out var wall,NavMesh.AllAreas));
                for(int j=-4;j<=4;j+=2)for(int i=-6;i<=6;i+=2){
                    var point=new Vector3(i,.5f,j);
                    bool on=NavMesh.SamplePosition(point,out var sample,.38f,NavMesh.AllAreas);
                    Record(on);
                    if(on)observations.Add(sample.position.y);
                }
            }finally{entry.Remove();}
            var mask=1<<28;
            for(int k=0;k<4;k++){
                var p=new Vector3(-5.37f+3*k,4,-2.21f);
                Record(Physics.SphereCast(p,.125f,Vector3.down,out var hit,6,mask));
                observations.Add(hit.distance);
                observations.Add(hit.textureCoord.x);
                observations.Add(hit.textureCoord.y);
                observations.Add(hit.triangleIndex);
            }
        }
        public void Begin()
        {
            phase=1;observations=new List<float>();
            initial=ground.SampleHeight(Vector3.zero);
            Measure();
        }
        public void Sculpt()
        {
            phase=2;
            var heights=new float[12,12];
            for(int z=0;z<12;z++)for(int x=0;x<12;x++)heights[z,x]=.25f;
            ground.terrainData.SetHeights(26,26,heights);
            Measure();
            ready=true;
        }
        void Start(){Begin();}
        void Update(){if(phase==1&&Time.frameCount>=12)Sculpt();}
    }
}
