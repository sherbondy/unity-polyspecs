using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

// Walk across two piers with a folding bridge. Rebuild without the
// bridge, price and disable a one-way link, then put the deck back.
public sealed class PiersTrial : HallTrial
{
    public Transform floor,deck;
    public NavMeshAgent runner;
    readonly Vector3 start=new Vector3(-4,.1f,0),end=new Vector3(4,.1f,0);
    readonly Bounds bounds=new Bounds(Vector3.zero,new Vector3(16,4,12));
    List<NavMeshBuildSource> geometry;
    NavMeshData mesh;
    NavMeshBuildSettings settings;
    NavMeshQueryFilter filter;
    NavMeshDataInstance entry;
    AsyncOperation work;
    int updates,age;
    const int FloorMask=1<<9;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        floor=new GameObject("Quay").transform;
        Transform Box(string label,float x,float width,float depth){
            var o=GameObject.CreatePrimitive(PrimitiveType.Cube);
            o.layer=9;o.name=label;o.transform.parent=floor;
            o.transform.position=new Vector3(x,-.1f,0);
            o.transform.localScale=new Vector3(width,.2f,depth);
            return o.transform;
        }
        Box("West",-3.5f,5,6);Box("East",3.5f,5,6);
        deck=Box("Span",0,2.2f,2.2f);
        var o=GameObject.CreatePrimitive(PrimitiveType.Capsule);
        o.name="Courier";DestroyImmediate(o.GetComponent<Collider>());
        o.transform.position=start;runner=o.AddComponent<NavMeshAgent>();
        runner.enabled=false;runner.speed=4;runner.acceleration=10;
        runner.radius=.3f;runner.height=1.8f;runner.stoppingDistance=.15f;
        camera.transform.position=new Vector3(0,13,-8);
        camera.transform.rotation=Quaternion.Euler(57,0,0);
        camera.orthographicSize=6;
    }
#endif
    void PreUpdate()=>updates++;
    void Collect(bool include){
        var marks=new List<NavMeshBuildMarkup>();
        var markup=new NavMeshBuildMarkup{root=deck,overrideIgnore=true,ignoreFromBuild=!include,
            overrideArea=true,area=0,applyToChildren=true,overrideGenerateLinks=true,generateLinks=false};
        Check(markup.root==deck&&markup.overrideArea&&markup.area==0&&markup.applyToChildren);
        Check(markup.overrideIgnore&&markup.ignoreFromBuild!=include&&markup.overrideGenerateLinks&&!markup.generateLinks);
        marks.Add(markup);
        geometry=new List<NavMeshBuildSource>();
        NavMeshBuilder.CollectSources(floor,FloorMask,NavMeshCollectGeometry.PhysicsColliders,0,marks,geometry);
        Check(geometry.Count==(include?3:2));
        float total=0;
        for(int i=0;i<geometry.Count;i++){
            var piece=geometry[i];Check(piece.component!=null);
            Check(piece.component.transform.parent==floor&&piece.area==0);
            Check(piece.shape==NavMeshBuildSourceShape.Box);
            total+=piece.size.x*piece.size.z;
        }
        Add(total);
        var visuals=new List<NavMeshBuildSource>();
        NavMeshBuilder.CollectSources(bounds,FloorMask,NavMeshCollectGeometry.RenderMeshes,0,false,marks,false,visuals);
        Check(visuals.Count==geometry.Count);
        float extent=0;
        foreach(var visual in visuals){
            Check(visual.sourceObject!=null&&visual.component is MeshRenderer&&visual.shape==NavMeshBuildSourceShape.Mesh);
            extent+=Mathf.Abs(visual.transform.MultiplyPoint3x4(Vector3.zero).x);
        }
        Add(extent);Mark();
    }
    void Route(bool connected,bool flat){
        var route=new NavMeshPath();
        bool calculated=NavMesh.CalculatePath(start,end,filter,route);
        Check(calculated);Check((route.status==NavMeshPathStatus.PathComplete)==connected);
        Add((int)route.status);
        var path=route.corners;
        var copy=new Vector3[32];
        int count=route.GetCornersNonAlloc(copy);
        Check(path.Length==count&&count>=2);
        for(int i=0;i<count;i++)Check(copy[i]==path[i]);
        Add(path[0]);Add(path[count-1]);
        Check(NavMesh.Raycast(start,end,out var hit,filter)!=flat);
        if(!flat){
            Check(hit.hit&&hit.distance>1);Add(hit.position);Add(hit.distance);
        }
        Check(NavMesh.SamplePosition(start,out var left,.4f,filter));
        Check(left.mask==1&&left.hit);Add(left.position);
        Check(NavMesh.FindClosestEdge(new Vector3(-3,0,2.2f),out var edge,filter));
        Add(edge.position);Add(edge.distance);
        route.ClearCorners();
        Check(route.corners.Length==0);
        Mark();
    }
    void Build(){
        NavMesh.onPreUpdate+=PreUpdate;
        Check(NavMesh.GetSettingsCount()>0);
        settings=NavMesh.GetSettingsByID(NavMesh.GetSettingsByIndex(0).agentTypeID);
        Check(NavMesh.GetSettingsNameFromID(settings.agentTypeID).Length>0);
        settings.overrideVoxelSize=true;settings.voxelSize=.1f;
        settings.overrideTileSize=true;settings.tileSize=128;
        settings.minRegionArea=.1f;
        Add(settings.agentRadius);Add(settings.agentHeight);Add(settings.agentClimb);Add(settings.agentSlope);
        filter=new NavMeshQueryFilter{areaMask=NavMesh.AllAreas,agentTypeID=settings.agentTypeID};
        int jump=NavMesh.GetAreaFromName("Jump");Check(jump>=2&&NavMesh.GetAreaFromName("Walkable")==0);
        filter.SetAreaCost(jump,2.5f);Add(filter.GetAreaCost(jump));
        Check(filter.areaMask==NavMesh.AllAreas&&filter.agentTypeID==settings.agentTypeID);
        var old=NavMesh.GetAreaCost(jump);
        NavMesh.SetAreaCost(jump,3);Check(NavMesh.GetAreaCost(jump)==3);NavMesh.SetAreaCost(jump,old);
        Collect(true);
        mesh=NavMeshBuilder.BuildNavMeshData(settings,geometry,bounds,Vector3.zero,Quaternion.identity);
        Check(mesh!=null);
        entry=NavMesh.AddNavMeshData(mesh);Check(entry.valid);
        entry.owner=this;Check(entry.owner==this);
        var triangles=NavMesh.CalculateTriangulation();
        Check(triangles.vertices.Length>=4&&triangles.indices.Length>0);
        Check(triangles.indices.Length==triangles.areas.Length*3);
        Add(mesh.position);Add(mesh.rotation);
        Route(true,true);
        Collect(false);
        deck.gameObject.SetActive(false);
        work=NavMeshBuilder.UpdateNavMeshDataAsync(mesh,settings,geometry,bounds);
        Check(work!=null);
    }
    void Cross(){
        Route(false,false);
        var jump=NavMesh.GetAreaFromName("Jump");
        var link=new NavMeshLinkData{agentTypeID=settings.agentTypeID,area=jump,
            startPosition=new Vector3(-2,0,0),endPosition=new Vector3(2,0,0),
            bidirectional=false,costModifier=1.5f,width=.5f};
        Check(!link.bidirectional&&link.width==.5f&&link.area==jump&&link.agentTypeID==filter.agentTypeID);
        Add(link.startPosition);Add(link.endPosition);Add(link.costModifier);
        var token=NavMesh.AddLink(link,Vector3.zero,Quaternion.identity);
        Check(NavMesh.IsLinkValid(token)&&NavMesh.IsLinkActive(token));
        NavMesh.SetLinkOwner(token,this);
        Check(NavMesh.GetLinkOwner(token)==this&&!NavMesh.IsLinkOccupied(token));
        Route(true,false);
        var reverse=new NavMeshPath();
        Check(NavMesh.CalculatePath(end,start,filter,reverse)&&reverse.status==NavMeshPathStatus.PathPartial);
        NavMesh.SetLinkActive(token,false);Check(!NavMesh.IsLinkActive(token));
        Route(false,false);
        NavMesh.SetLinkActive(token,true);
        NavMesh.RemoveLink(token);Check(!NavMesh.IsLinkValid(token));
        deck.gameObject.SetActive(true);Collect(true);
        Check(NavMeshBuilder.UpdateNavMeshData(mesh,settings,geometry,bounds));
        Route(true,true);
        runner.enabled=true;
        Check(runner.Warp(start)&&runner.isOnNavMesh);
        Check(runner.isActiveAndEnabled);
        var run=new NavMeshPath();
        Check(runner.CalculatePath(end,run)&&run.status==NavMeshPathStatus.PathComplete);
        Check(runner.SetPath(run));
        runner.isStopped=true;Check(runner.isStopped);runner.isStopped=false;
        runner.SetAreaCost(jump,4);Add(runner.GetAreaCost(jump));
        Check(runner.SetDestination(end));
        Mark();
    }
    void Arrived(){
        Check(updates>0);Check(runner.pathStatus==NavMeshPathStatus.PathComplete);
        Check(!runner.pathPending&&runner.isOnNavMesh);
        Check((runner.transform.position-start).x>7.5f);
        runner.ResetPath();Check(!runner.hasPath);
        runner.enabled=false;
        entry.Remove();Check(!entry.valid);
        Check(!NavMesh.SamplePosition(start,out var hit,.4f,NavMesh.AllAreas));
        NavMesh.onPreUpdate-=PreUpdate;
        Destroy(mesh);
        Add(updates>20);Finish();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            ++age;
            if(age==1)Build();
            else if(work!=null){
                if(work.isDone){work=null;Cross();}
            }else if(!runner.pathPending&&runner.remainingDistance<=.24f&&runner.transform.position.x>3.72f)Arrived();
            if(age>300)throw new InvalidOperationException("The courier did not reach the other pier.");
        }catch(Exception e){Fail(e);}
    }
}
