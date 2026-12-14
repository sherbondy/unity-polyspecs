using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public sealed class NavWalkChecks
    {
        [Serializable] public sealed class Run
        {
            public int hz;
            public float speed, acceleration, radius, stop;
            public bool autoBrake, avoid;
            public float distance=6f;
            public int pauseAt, resumeAt;
            public List<int> frames=new List<int>();
        }

        [Serializable] public sealed class Capture
        {
            public string unity=Application.unityVersion;
            public int scale=100000;
            public string[] fields={"position","speed","desired","remaining","hasPath","pending","stopped","status","target","next","destination"};
            public List<Run> runs=new List<Run>();
        }

        [UnityTest] public IEnumerator StraightWalk()
        {
            var oldStep=Time.captureDeltaTime;
            var recorder=new Capture();
            var config=NavMesh.GetSettingsByIndex(0);
            var source=new NavMeshBuildSource{
                shape=NavMeshBuildSourceShape.Box,
                transform=Matrix4x4.Translate(new Vector3(0,-.05f,0)),
                size=new Vector3(24,.1f,8)
            };
            var data=NavMeshBuilder.BuildNavMeshData(config,new List<NavMeshBuildSource>{source},
                new Bounds(Vector3.zero,new Vector3(40,16,16)),Vector3.zero,Quaternion.identity);
            var platform=NavMesh.AddNavMeshData(data);
            GameObject actor=null;
            try{
                Assert.IsTrue(platform.valid);
                Assert.IsTrue(NavMesh.SamplePosition(new Vector3(-3,0,0),out var start,1,-1));
                var runs=new List<Run>();
                int Q(float v)=>float.IsFinite(v)?Mathf.RoundToInt(v*recorder.scale):int.MaxValue;
                foreach(int hz in new[]{30,60,90}){
                    foreach(int trial in new[]{0,1,2}){
                        var run=new Run{hz=hz,speed=trial==2?4:3.5f,acceleration=trial==2?18:8,radius=.5f,
                            stop=trial==1?.35f:0,autoBrake=trial!=2,pauseAt=trial==1?hz/2:-1,resumeAt=trial==1?hz:-1};
                        runs.Add(run);
                    }
                }
                void Case(float radius=.5f,float speed=3.5f,float acceleration=8,float stop=0,
                    bool brake=true,bool avoid=false,float distance=6)
                {
                    runs.Add(new Run{hz=60,radius=radius,speed=speed,acceleration=acceleration,
                        stop=stop,autoBrake=brake,avoid=avoid,distance=distance,pauseAt=-1,resumeAt=-1});
                }
                Case(stop:1,avoid:true);
                Case(stop:1);
                Case(stop:1,brake:false,avoid:true);
                Case(stop:1,brake:false);
                Case(speed:8,acceleration:3);
                Case(stop:.5f,avoid:true);
                Case(speed:2,avoid:true);
                Case(distance:.6f,avoid:true);
                Case(radius:.25f,avoid:true);
                Case(radius:1);
                Case(acceleration:2,avoid:true);
                Case(acceleration:18);
                Case(stop:1.4f);
                Case(stop:.7f,brake:false,avoid:true);
                Case(radius:.1f,avoid:true);
                Case(speed:6,avoid:true);
                foreach(var run in runs){
                    recorder.runs.Add(run);
                    var hz=run.hz;
                    var destination=start.position+Vector3.right*run.distance;
                    Time.captureDeltaTime=1f/run.hz;
                    yield return null;
                    actor=new GameObject("Walker");
                    actor.transform.position=start.position;
                    actor.transform.rotation=Quaternion.LookRotation(Vector3.right);
                    var agent=actor.AddComponent<NavMeshAgent>();
                    agent.radius=run.radius;agent.speed=run.speed;agent.acceleration=run.acceleration;
                    agent.autoBraking=run.autoBrake;agent.stoppingDistance=run.stop;
                    agent.obstacleAvoidanceType=run.avoid?ObstacleAvoidanceType.HighQualityObstacleAvoidance:
                        ObstacleAvoidanceType.NoObstacleAvoidance;
                    yield return null;
                    Assert.IsTrue(agent.isOnNavMesh);
                    Assert.IsTrue(agent.SetDestination(destination));
                    for(int t=0;t<=hz*4;t++){
                        if(t==run.pauseAt)agent.isStopped=true;
                        if(t==run.resumeAt)agent.isStopped=false;
                        run.frames.AddRange(new[]{Q(actor.transform.position.x),Q(agent.velocity.x),Q(agent.desiredVelocity.x),
                            Q(agent.remainingDistance),agent.hasPath?1:0,agent.pathPending?1:0,agent.isStopped?1:0,
                            (int)agent.pathStatus,Q(agent.steeringTarget.x),Q(agent.nextPosition.x),Q(agent.destination.x)});
                        if(t>hz&&!agent.pathPending&&!agent.hasPath&&agent.velocity.sqrMagnitude<.00001f)break;
                        yield return null;
                    }
                    Assert.That(Mathf.Abs(actor.transform.position.x-destination.x),Is.LessThan(run.stop+.15f));
                    Object.Destroy(actor);
                    yield return null;
                    actor=null;
                }
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/nav-walk.json",JsonUtility.ToJson(recorder));
            }finally{
                Time.captureDeltaTime=oldStep;
                if(actor)Object.Destroy(actor);
                if(platform.valid)platform.Remove();
                Object.Destroy(data);
            }
        }
    }
}
