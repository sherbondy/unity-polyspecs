using System;
using UnityEngine;
using UnityEngine.AI;
using System.Collections.Generic;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class PortageTrial : MonoBehaviour
{
    public NavMeshAgent runner, carrier;
    NavMeshData surface;
    NavMeshDataInstance floor;
    NavMeshLinkInstance ferry;
    Vector3 dock;
    int tick, iterations, jump;
    float originalCost;
    NavMeshPath route;

    public int count, stage, checks;
    public int[] sections = new int[19];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Project(NavMeshAgent a)
    {
        a.gameObject.SetActive(true);
        Check(a.isOnNavMesh,"Pier map");
        a.isStopped=true;
        Note(a.nextPosition);
        Note(a.navMeshOwner==this);
        Note(a.GetAreaCost(jump));
    }

    void Route(NavMeshAgent a)
    {
        bool ok=a.CalculatePath(dock,route);
        Note(ok);
        Note((int)route.status);
        Note(route.corners.Length);
        var corners=new Vector3[12];
        int n=route.GetCornersNonAlloc(corners);
        Note(n);
        Note(n>0 ? corners[0] : Vector3.zero);
        Note(n>0 ? corners[n-1] : Vector3.zero);
        for(int i=0;i<corners.Length;i++)Note(corners[i]);
        Check(n==route.corners.Length,"Corner count");
    }

    void Observe(NavMeshAgent a)
    {
        Note(a.isOnNavMesh);
        Note(a.isStopped);
        Note(a.pathPending);
        Note(a.hasPath);
        Note(a.isPathStale);
        Note((int)a.pathStatus);
        Note(a.destination);
        Note(a.steeringTarget);
        Note(a.nextPosition);
        Note(a.velocity);
        Note(a.GetAreaCost(jump));
        Note(a.autoRepath);
        Note(a.areaMask);
    }

    void Snapshot()
    {
        Observe(runner);
        Observe(carrier);
        Note(NavMesh.IsLinkActive(ferry));
        Note(NavMesh.IsLinkOccupied(ferry));
    }

    void Start()
    {
        iterations=NavMesh.pathfindingIterationsPerFrame;
        jump=NavMesh.GetAreaFromName("Jump");
        originalCost=NavMesh.GetAreaCost(jump);
        var settings=NavMesh.GetSettingsByIndex(0);
        settings.agentTypeID=runner.agentTypeID;
        settings.overrideVoxelSize=true;
        settings.voxelSize=.1f;
        settings.overrideTileSize=true;
        settings.tileSize=48;
        settings.minRegionArea=.1f;
        var geometry=new List<NavMeshBuildSource>();
        for(int i=0;i<2;i++) geometry.Add(new NavMeshBuildSource{
            area=0,shape=NavMeshBuildSourceShape.Box,
            size=new Vector3(12,.4f,6),transform=Matrix4x4.Translate(new Vector3(i==0?-8:8,-.2f,0))});
        surface=NavMeshBuilder.BuildNavMeshData(settings,geometry,new Bounds(Vector3.zero,new Vector3(30,8,8)),
            Vector3.zero,Quaternion.identity);
        Check(surface!=null,"Ferry geometry");
        floor=NavMesh.AddNavMeshData(surface);
        floor.owner=this;
        Note(floor.valid);
        Note(floor.owner==this);
        Note(settings.agentTypeID);
        Note(settings.tileSize);
        Note(settings.voxelSize);
        Note(settings.agentRadius);
        Note(jump);
        Note(originalCost);
        End();

        Project(runner);
        Project(carrier);
        route=new NavMeshPath();
        Check(NavMesh.SamplePosition(new Vector3(12,0,1.3f),out var hit,1,1),"Dock");
        dock=hit.position;
        Note(dock);
        Route(runner);
        Route(carrier);
        End();

        ferry=NavMesh.AddLink(new NavMeshLinkData{
            area=jump,agentTypeID=runner.agentTypeID,startPosition=new Vector3(-4,0,0),
            endPosition=new Vector3(4,0,0),bidirectional=true,width=0,costModifier=-1});
        NavMesh.SetLinkOwner(ferry,this);
        Note(NavMesh.GetLinkOwner(ferry)==this);
        Note(NavMesh.IsLinkValid(ferry));
        Route(runner);
        Route(carrier);
        End();
    }

    void Update()
    {
        if (complete) return;
        tick++;
        switch(tick)
        {
            case 1:
                NavMesh.pathfindingIterationsPerFrame=1;
                Note(NavMesh.pathfindingIterationsPerFrame);
                Check(runner.SetDestination(dock),"First route");
                carrier.destination=dock;
                Snapshot();
                End();
                break;
            case 60:
                Snapshot();
                Check(runner.hasPath && carrier.hasPath,"Both routes");
                Route(carrier);
                End();
                break;
            case 61:
                runner.SetAreaCost(jump,3);
                Snapshot();
                carrier.areaMask=1;
                Snapshot();
                NavMesh.SetAreaCost(jump,4);
                Snapshot();
                End();
                break;
            case 62:
                Snapshot();
                carrier.ResetPath();
                runner.ResetPath();
                carrier.areaMask=NavMesh.AllAreas;
                NavMesh.SetAreaCost(jump,originalCost);
                NavMesh.pathfindingIterationsPerFrame=iterations;
                Check(runner.CalculatePath(dock,route) && runner.SetPath(route),"Install path");
                Snapshot();
                End();
                break;
            case 63:
                NavMesh.SetLinkActive(ferry,false);
                Route(carrier);
                Snapshot();
                break;
            case 64:
                Snapshot();
                End();
                break;
            case 65:
                NavMesh.SetLinkActive(ferry,true);
                runner.ResetPath();
                Check(carrier.SetDestination(dock),"Reopened");
                Check(carrier.SetDestination(new Vector3(-7,0,1)),"Short route");
                Snapshot();
                break;
            case 72:
                Snapshot();
                carrier.isStopped=false;
                End();
                break;
            case 130:
                Snapshot();
                carrier.ResetPath();
                Check(runner.Warp(dock),"Warp");
                Check(runner.CalculatePath(new Vector3(-12,0,1),route),"Return");
                Note((int)route.status);
                End();
                Snapshot();
                runner.isStopped=true;
                carrier.isStopped=true;
                runner.areaMask=1;
                runner.SetAreaCost(jump,3);
                Snapshot();
                NavMesh.SetAreaCost(jump,5);
                Snapshot();
                End();
                break;
            case 131:
                Snapshot();
                runner.areaMask=NavMesh.AllAreas;
                NavMesh.SetAreaCost(jump,originalCost);
                runner.SetDestination(new Vector3(7,0,1));
                Snapshot();
                // Overlapping requests while a path is pending.
                runner.SetDestination(new Vector3(7.5f,0,1));
                Snapshot();
                carrier.SetDestination(new Vector3(-11.8f,0,1));
                Snapshot();
                carrier.SetDestination(new Vector3(-10,0,1));
                Snapshot();
                End();
                break;
            case 132:
                Snapshot();
                runner.SetAreaCost(jump,3);
                carrier.areaMask=1;
                Snapshot();
                End();
                break;
            case 133:
                Snapshot();
                runner.SetDestination(new Vector3(9,0,1));
                Snapshot();
                carrier.ResetPath();
                Snapshot();
                runner.ResetPath();
                Snapshot();
                End();
                break;
            case 134:
                Snapshot();
                runner.isStopped=true;
                Check(runner.CalculatePath(new Vector3(10,0,1),route),"Same pier");
                Note(runner.SetPath(route));
                Snapshot();
                Check(carrier.Warp(new Vector3(-11,0,1)),"Pier warp");
                runner.SetAreaCost(jump,3);
                Snapshot();
                End();
                break;
            case 135:
                Snapshot();
                runner.autoRepath=true;
                carrier.autoRepath=true;
                runner.SetAreaCost(jump,4);
                carrier.SetAreaCost(jump,5);
                Snapshot();
                End();
                break;
            case 136:
                Snapshot();
                NavMesh.SetLinkActive(ferry,false);
                Snapshot();
                End();
                break;
            case 137:
                Snapshot();
                NavMesh.SetLinkActive(ferry,true);
                Snapshot();
                End();
                break;
            case 150:
                Snapshot();
                runner.gameObject.SetActive(false);
                carrier.gameObject.SetActive(false);
                NavMesh.RemoveLink(ferry);
                floor.Remove();
                Note(NavMesh.IsLinkValid(ferry));
                Note(floor.valid);
                Destroy(surface);
                End();
                complete=true;
                break;
        }
    }
}
