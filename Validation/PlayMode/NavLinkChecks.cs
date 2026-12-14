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
    public sealed class NavLinkChecks
    {
        [System.Serializable] public sealed class Run
        {
            public int hz;
            public float speed,radius,width,distance,approach;
            public List<int> frames=new List<int>();
        }
        [System.Serializable] public sealed class Capture
        {
            public string unity=Application.unityVersion;
            public float start,goal;
            public int scale=10000;
            public string[] fields={"position","velocity","remaining","target","hasPath","pending","onLink","occupied"};
            public List<Run> runs=new List<Run>();
        }
        [UnityTest] public IEnumerator AutomaticLink()
        {
            var old=Time.captureDeltaTime;
            var recorder=new Capture();
            NavMeshBuildSource Tile(float x)=>new NavMeshBuildSource{shape=NavMeshBuildSourceShape.Box,
                transform=Matrix4x4.Translate(new Vector3(x,-.05f,0)),size=new Vector3(10,.1f,8)};
            var settings=NavMesh.GetSettingsByIndex(0);
            var data=NavMeshBuilder.BuildNavMeshData(settings,new List<NavMeshBuildSource>{Tile(-6),Tile(6)},
                new Bounds(Vector3.zero,new Vector3(32,8,16)),Vector3.zero,Quaternion.identity);
            var platform=NavMesh.AddNavMeshData(data);
            GameObject actor=null;
            NavMeshLinkInstance link=default;
            try{
                Assert.IsTrue(platform.valid);
                Assert.IsTrue(NavMesh.SamplePosition(new Vector3(-7,0,0),out var start,1,-1));
                Assert.IsTrue(NavMesh.SamplePosition(new Vector3(7,0,0),out var goal,1,-1));
                recorder.start=start.position.x;recorder.goal=goal.position.x;
                int Q(float v)=>float.IsFinite(v)?Mathf.RoundToInt(v*recorder.scale):int.MaxValue;
                void Add(int hz,float speed=3.5f,float radius=.5f,float distance=5,float width=0,float approach=7)
                {
                    recorder.runs.Add(new Run{hz=hz,speed=speed,radius=radius,width=width,distance=distance,approach=approach});
                }
                Add(30);Add(60);Add(90);Add(60,2);Add(60,6.2f);Add(60,3.5f,.2f);
                Add(60,3.5f,1);Add(60,3.5f,.5f,4);Add(60,3.5f,.5f,8);
                Add(60,3.5f,.5f,5,1.6f);Add(60,3.5f,.5f,5,0,3);Add(60,3.5f,.5f,5,0,2.5f);
                foreach(var r in recorder.runs){
                    Time.captureDeltaTime=1f/r.hz;
                    float y=start.position.y;
                    var entry=new Vector3(-r.distance*.5f,y,0);
                    link=NavMesh.AddLink(new NavMeshLinkData{
                        startPosition=entry,endPosition=new Vector3(-entry.x,y,0),area=2,width=r.width,
                        agentTypeID=settings.agentTypeID,bidirectional=true,costModifier=1});
                    yield return null;
                    actor=new GameObject("Runner");
                    actor.transform.position=new Vector3(-r.approach,y,0);
                    var agent=actor.AddComponent<NavMeshAgent>();
                    agent.obstacleAvoidanceType=ObstacleAvoidanceType.NoObstacleAvoidance;
                    agent.radius=r.radius;agent.speed=r.speed;agent.acceleration=18;agent.updateRotation=false;
                    yield return null;
                    Assert.IsTrue(agent.SetDestination(goal.position));
                    bool crossed=false;
                    for(int i=0;i<r.hz*10;i++){
                        crossed|=agent.isOnOffMeshLink;
                        r.frames.AddRange(new[]{Q(actor.transform.position.x),Q(agent.velocity.x),Q(agent.remainingDistance),
                            Q(agent.steeringTarget.x),agent.hasPath?1:0,agent.pathPending?1:0,agent.isOnOffMeshLink?1:0,
                            NavMesh.IsLinkOccupied(link)?1:0});
                        if(actor.transform.position.x>6.98f&&!agent.hasPath)break;
                        yield return null;
                    }
                    Directory.CreateDirectory("Builds");
                    File.WriteAllText("Builds/nav-link.json",JsonUtility.ToJson(recorder));
                    Assert.IsTrue(crossed);
                    Assert.Greater(actor.transform.position.x,6.95f);
                    Object.Destroy(actor);NavMesh.RemoveLink(link);
                    yield return null;actor=null;
                }
            }finally{
                if(actor)Object.Destroy(actor);
                if(link.valid)NavMesh.RemoveLink(link);
                if(platform.valid)platform.Remove();
                Object.Destroy(data);
                Time.captureDeltaTime=old;
            }
        }
    }
}
