#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;

namespace PolySpecs.Measurements
{
    public static class CrossingSetup
    {
        public static CrossingProbe Create(GameObject parent,out NavMeshData data)
        {
            GameObject Add(string label,Vector3 position)
            {
                var piece=new GameObject(label);
                piece.transform.SetParent(parent.transform,false);
                piece.transform.position=position;
                return piece;
            }
            var ground=Add("Ground",Vector3.zero).AddComponent<NavMeshSurface>();
            var shape=new NavMeshBuildSource{shape=NavMeshBuildSourceShape.Box,
                transform=Matrix4x4.Translate(new Vector3(0,-.05f,0)),size=new Vector3(20,.1f,12)};
            data=NavMeshBuilder.BuildNavMeshData(ground.GetBuildSettings(),new List<NavMeshBuildSource>{shape},
                new Bounds(Vector3.zero,new Vector3(32,16,24)),Vector3.zero,Quaternion.identity);
            if(!data)throw new InvalidOperationException("Unity walkway bake failed");
            ground.navMeshData=data;ground.AddData();
            var probe=Add("Probe",Vector3.zero).AddComponent<CrossingProbe>();
            var gate=Add("Gate",new Vector3(0,0,4)).AddComponent<NavMeshObstacle>();
            gate.shape=NavMeshObstacleShape.Box;
            gate.size=Vector3.one*2;gate.carving=true;gate.carveOnlyStationary=true;
            gate.carvingTimeToStationary=.1f;gate.carvingMoveThreshold=.1f;
            probe.gate=gate;
            probe.east=Add("East",Vector3.left*4).AddComponent<NavMeshAgent>();
            probe.west=Add("West",Vector3.right*4).AddComponent<NavMeshAgent>();
            return probe;
        }
    }
}
#endif
