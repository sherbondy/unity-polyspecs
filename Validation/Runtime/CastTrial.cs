using System;
using Unity.Collections;
using Unity.Jobs;
using UnityEngine;

// Cast a fan of queries onto a trigger, a solid wall and a three-face
// mesh. Unity allows unordered blocks. Measure each contact by target.
public sealed class CastTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[4096];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    const int Mask=1<<8;
    void Read(float x){samples[count++]=x;}
    void Read(Vector3 x){Read(x.x);Read(x.y);Read(x.z);}
    void Check(bool ok){
        if(!ok)throw new Exception("Batch "+phase+", check "+checks);
        checks++;
    }
    static QueryParameters Filter(int i){
        return new QueryParameters(i%3==2?Mask|512:Mask,false,(i&1)==0?QueryTriggerInteraction.Collide:QueryTriggerInteraction.Ignore,false);
    }
    void State(QueryParameters q){
        Read(q.layerMask);
        Read(q.hitMultipleFaces?1:0);
        Read((int)q.hitTriggers);
        Read(q.hitBackfaces?1:0);
    }
    int Slot(Collider collider){
        var name=collider.gameObject.name;
        return name=="Gate"?0:name=="Wall"?1:name=="Beyond"?2:-1;
    }
    void Scan(NativeArray<RaycastHit> hits,int groups,int width,bool faces=false){
        for(int i=0;i<groups;i++){
            int seen=0;
            var table=new RaycastHit[3];
            for(int j=0;j<width;j++){
                var h=hits[i*width+j];
                if(!h.collider)break;
                int k=faces?h.triangleIndex:Slot(h.collider);
                Check(k>=0&&k<3&&(seen&(1<<k))==0);
                Check(h.colliderEntityId==h.collider.GetEntityId());
                seen|=1<<k;table[k]=h;
            }
            Read(seen);
            for(int k=0;k<3;k++){
                if((seen&(1<<k))==0)continue;
                var h=table[k];
                Read(h.distance);Read(h.point);Read(h.normal);
                if(faces)Read(h.barycentricCoordinate);
                Check(h.rigidbody==null&&h.transform==h.collider.transform);
            }
        }
    }
    void Areas(NativeArray<ColliderHit> hits,int groups,int width){
        for(int i=0;i<groups;i++){
            int seen=0;
            for(int j=0;j<width;j++){
                var h=hits[i*width+j];
                if(!h.collider)break;
                int k=Slot(h.collider);
                Check(k>=0&&(seen&(1<<k))==0);
                Check(h.entityId==h.collider.GetEntityId());
                seen|=1<<k;
            }
            Read(seen);
        }
    }
    static void Store<T>(NativeArray<T> buffer,int i,T value) where T:struct{buffer[i]=value;}
    void Rays(){
        State(QueryParameters.Default);
        State(default(QueryParameters));
        var opts=Filter(0);
        var ray=new RaycastCommand(Vector3.zero,Vector3.forward,opts,12);
        opts.layerMask=0;
        Check(ray.queryParameters.layerMask==Mask);
        ray.physicsScene=Physics.defaultPhysicsScene;
        Check(ray.physicsScene.IsValid());
        const int n=14;
        using(var commands=new NativeArray<RaycastCommand>(n,Allocator.TempJob))
        using(var results=new NativeArray<RaycastHit>(n*4,Allocator.TempJob))
        using(var first=new NativeArray<RaycastHit>(n,Allocator.TempJob)){
            for(int i=0;i<n;i++){
                ray.from=new Vector3(i<12?0:2,.05f,0);
                ray.direction=Vector3.forward;
                ray.distance=3+3*(i%3);
                ray.queryParameters=Filter(i);
                Store(commands,i,ray);
            }
            var a=RaycastCommand.ScheduleBatch(commands,results,2,4);
            var b=RaycastCommand.ScheduleBatch(commands,first,1,a);
            b.Complete();
            Check(a.IsCompleted);
            for(int i=0;i<n;i++){
                var x=commands[i];
                Read(x.from);Read(x.direction);Read(x.distance);State(x.queryParameters);
            }
            Scan(results,n,4);
            Scan(first,n,1);
        }
    }
    void MeshHits(){
        var keep=Physics.queriesHitBackfaces;
        Physics.queriesHitBackfaces=false;
        using(var commands=new NativeArray<RaycastCommand>(4,Allocator.TempJob))
        using(var results=new NativeArray<RaycastHit>(16,Allocator.TempJob)){
            for(int i=0;i<4;i++){
                bool back=i>1;
                var pos=new Vector3(5.125f,.25f,back?9:0);
                var p=new QueryParameters(1<<10,i!=1,QueryTriggerInteraction.Ignore,i==3);
                Store(commands,i,new RaycastCommand(Physics.defaultPhysicsScene,pos,back?Vector3.back:Vector3.forward,p,10f));
            }
            var job=RaycastCommand.ScheduleBatch(commands,results,1,4);
            job.Complete();
            Scan(results,4,4,true);
            Check(!Physics.queriesHitBackfaces);
        }
        Physics.queriesHitBackfaces=keep;
    }
    void Volume(bool overlap){
        const int n=8;
        var world=Physics.defaultPhysicsScene;
        var extent=Vector3.one*.25f;
        var rot=Quaternion.identity;
        using(var hits=new NativeArray<RaycastHit>(4*n,Allocator.TempJob))
        using(var found=new NativeArray<ColliderHit>(4*n,Allocator.TempJob))
        using(var sphere=new NativeArray<SpherecastCommand>(n,Allocator.TempJob))
        using(var box=new NativeArray<BoxcastCommand>(n,Allocator.TempJob))
        using(var capsule=new NativeArray<CapsulecastCommand>(n,Allocator.TempJob))
        using(var balls=new NativeArray<OverlapSphereCommand>(n,Allocator.TempJob))
        using(var crates=new NativeArray<OverlapBoxCommand>(n,Allocator.TempJob))
        using(var rods=new NativeArray<OverlapCapsuleCommand>(n,Allocator.TempJob)){
            for(int i=0;i<n;i++){
                var p=Filter(i);
                var o=new Vector3(i==7?2:0,0,0);
                var d=Vector3.forward;
                var up=Vector3.up*.125f;
                var center=o+Vector3.forward*(2+3*(i%3));
                Store(sphere,i,new SpherecastCommand(world,o,.25f,d,p,10));
                Store(box,i,new BoxcastCommand(o,extent,rot,d,p,10));
                Store(capsule,i,new CapsulecastCommand(world,o-up,o+up,.25f,d,p,10));
                Store(balls,i,new OverlapSphereCommand(center,.5f,p));
                Store(rods,i,new OverlapCapsuleCommand(world,center-up,center+up,.5f,p));
                Store(crates,i,new OverlapBoxCommand(center,extent,rot,p));
            }
            if(overlap){
                OverlapBoxCommand.ScheduleBatch(crates,found,1,4).Complete();Areas(found,n,4);
                OverlapSphereCommand.ScheduleBatch(balls,found,2,4).Complete();Areas(found,n,4);
                OverlapCapsuleCommand.ScheduleBatch(rods,found,3,4).Complete();Areas(found,n,4);
            }else{
                SpherecastCommand.ScheduleBatch(sphere,hits,1,4).Complete();Scan(hits,n,4);
                BoxcastCommand.ScheduleBatch(box,hits,2,4).Complete();Scan(hits,n,4);
                CapsulecastCommand.ScheduleBatch(capsule,hits,3,4).Complete();Scan(hits,n,4);
            }
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0:Physics.SyncTransforms();Rays();break;
                case 1:Volume(false);break;
                case 2:Volume(true);break;
                case 3:MeshHits();break;
            }
            phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==4;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
