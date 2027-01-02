import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationFixture} from '../tools/navigation-motion.mjs';

const point=(x=0,y=0,z=0)=>({x,y,z}),whole=-1;
const modern='Unity.AI.Navigation.LowLevel.',old='Experimental.AI.';
const success=0x40000000,more=16,partial=64,exhausted=32,busy=0x20000000;
const failure=0x80000000|0;
function world({legacy=false,linked=false,rows}={}){
    const {create,scene}=navigationFixture('walk'),doc=scene();
    doc.nodes=doc.nodes.filter(n=>n.name!=='Probe');
    const raw=doc.navMesh.assets[0];
    rows??=linked?[[-6,-2,0],[2,6,0]]:[[-6,-2,0],[-2,2,3],[2,6,0]];
    raw.vertices=rows.flatMap(([x,d,,lo=-2,hi=2])=>[x,0,lo,x,0,hi,d,0,hi,d,0,lo]);
    raw.indices=rows.flatMap((_,i)=>[0,1,2,0,2,3].map(k=>k+4*i));
    raw.areas=rows.flatMap(r=>[r[2],r[2]]);
    doc.navMesh.queries=true;
    doc.buffers=doc.values=doc.jobs=true;
    const {state:s,tick}=create({},doc);
    const nav=(name,...a)=>s.call('AI.NavMesh',name,null,a);
    const call=(x,name,...a)=>s.call(x.$type,name,x,a);
    const z=(t,name,...a)=>s.call(t,name,null,a);
    const wt=legacy?old+'NavMeshWorld':modern+'NavWorld',bt=legacy?old+'NavMeshQuery':modern+'NavQueryBuffer';
    const w=z(wt,'GetDefaultWorld');
    const make=(max=32,alloc=3)=>z(bt,'.ctor',w,alloc,max);
    const q=make();
    const run=(name,...a)=>call(legacy?q:w,name,...a);
    const map=(x,z=0,mask=whole)=>run('MapLocation',point(x,.1,z),point(.5,1,.5),0,mask);
    const step=(name,b,...a)=>legacy?call(b,name,...a):run(name,b,...a);
    function path(a,d,mask=whole,buffer=q){
        const out={},path=new Array(32);
        let status=step('BeginFindPath',buffer,a,d,mask,[]);
        let visits=0;
        while(status&busy){
            status=step(legacy?'UpdateFindPath':'ContinueFindPath',buffer,1,s.ref(out,'visits'));
            assert(out.visits===0||out.visits===1);
            visits+=out.visits;
            assert(visits<32);
        }
        assert(status&success);
        status=step('EndFindPath',buffer,s.ref(out,'size'));
        assert(status&success);
        const n=step(legacy?'GetPathResult':'GetResultFromFindPath',buffer,path);
        assert.equal(n,out.size);
        return {status,visits,ids:path.slice(0,n)};
    }
    const equals=(a,d)=>z(a.$type,'op_Equality',a,d);
    const join=(two=false)=>nav('AddLink',{startPosition:point(-3),endPosition:point(3),area:2,
        agentTypeID:0,width:0,bidirectional:two,costModifier:-1});
    return {w,make,q,call,run,z,s,map,path,nav,tick,equals,join};
}

test('Remaining distance covers three segments, becoming unknown only outside the local corridor',()=>{
    // A three-segment path on the stairs in Unity 6.7 reports the sum
    // of all three lengths. Longer corridors become finite after a turn.
    const {s,tick,call}=world({rows:[[-6,-2,0],[-2,2,0,.5,2],[2,6,0],[6,10,0,-2,-1.5],[10,14,0]]});
    const actor=s.find('Agent').components['AI.NavMeshAgent'];
    const run=(name,...args)=>call(actor,name,...args);
    function follow(end){
        assert.equal(run('Warp',point(-5,0,-1)),1);
        assert.equal(run('SetDestination',end),1);
        tick(1);
        assert.equal(run('get_pathPending'),0);
        const path=run('get_path');
        return call(path,'get_corners');
    }
    const length=points=>points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(
        p.x-points[i].x,p.y-points[i].y,p.z-points[i].z),0);
    const first=follow(point(5,0,-1));
    assert.equal(first.length,4);
    assert.ok(Math.abs(run('get_remainingDistance')-length(first))<1e-5);
    const second=follow(point(13,0,1));
    assert.ok(second.length>4);
    assert.equal(run('get_remainingDistance'),Infinity);
    for(let i=0;i<600&&!Number.isFinite(run('get_remainingDistance'));i++)tick(1);
    const next=call(run('get_path'),'get_corners');
    assert.equal(next.length,4);
    assert.ok(Math.abs(run('get_remainingDistance')-length(next))<1e-5);
});

test('The far wall beyond a turn does not slow the approach to a clear corner',()=>{
    function walk(width){
        const {s,tick,call}=world({rows:[[-6,-1,0,-1,1],[-1,width,0,-1,8]]});
        const actor=s.find('Agent').components['AI.NavMeshAgent'];
        const run=(name,...args)=>call(actor,name,...args);
        run('set_speed',3.5);
        run('set_radius',.5);
        run('set_obstacleAvoidanceType',4);
        assert.equal(run('Warp',point(-5)),1);
        assert.equal(run('SetDestination',point(0,0,7)),1);
        const approach=[];
        for(let i=0;i<180;i++){
            tick(1,1/30);
            const p=run('get_nextPosition');
            assert.ok(p.x<=width+1e-5&&p.z>=-1.00001);
            if(i<40){
                const {x,z}=run('get_desiredVelocity');
                approach.push(x,z,p.x,p.z);
            }
        }
        const {x,z}=run('get_nextPosition');
        assert.ok(Math.hypot(x,z-7)<.01);
        return approach;
    }
    const a=walk(1),b=walk(7);
    assert.ok(a.every((value,i)=>Math.abs(value-b[i])<1e-5));
});

test('Wide links retain the approach coordinate when ranking two separate landing polygons',()=>{
    // Unity 6.7 NavQueryBuffer, one node per ContinueFindPath call. All
    // routes cross the same link. A second landing can be visited first.
    const {path,map,nav,run,equals}=world({rows:[[-5.85,-2.15,0,-1.85,-.35],[-5.85,-2.15,0,.4,1.9],
        [2.15,5.9,0,-1.85,1.9]]});
    for(const dir of [-1,1])for(const cost of [1,2,4,10]){
        const link=nav('AddLink',{startPosition:point(-3*dir),endPosition:point(3*dir),
            area:2,agentTypeID:0,width:4,bidirectional:true,costModifier:cost});
        const node=run('GetLinkNode',link);
        for(const z of [-1,1])for(const target of [-1,1])for(const x of [-3,-5.5]){
            const a=map(3,z),d=map(x,target),result=path(a,d);
            const visits=cost===10?(z===target?3:4):x===-3?3:4;
            assert.equal(result.visits,visits,JSON.stringify({dir,cost,z,target,x}));
            assert.equal(result.status,success);
            assert.equal(result.ids.length,3);
            assert(equals(result.ids[0],a.node)&&equals(result.ids[1],node)&&equals(result.ids[2],d.node));
        }
        nav('RemoveLink',link);
    }
});

for(const legacy of [false,true]){
    const type=legacy?'NavMeshQuery':'NavWorld';
    test(type+' maps a route across two seams without exposing the triangles of a fan',()=>{
        const {s,run,call,equals,path,map}=world({legacy});
        const a=map(-4),d=map(4),id=call(a,legacy?'get_polygon':'get_node');
        assert(run('IsValid',id)&&run('IsValid',a));
        assert.equal(run('IsValid',map(0,0,~8)),0);
        assert.equal(run('IsValid',map(20)),0);
        assert.equal(run('IsValid',run('MapLocation',point(-4,1),point(2,.3,1),0,-1)),0);
        const p=path(a,d);
        assert.equal(p.status,success);
        assert.equal(p.ids.length,3);
        assert.equal(p.visits,3);
        assert(equals(p.ids[0],id));
        const vertices=new Array(3),nodes=new Array(2),edges=[],o={};
        assert.equal(run('GetEdgesAndNeighbors',id,vertices,nodes,edges,s.ref(o,'nv'),s.ref(o,'ne')),success|more);
        assert.equal(o.nv,4);assert.equal(o.ne,1);
        assert(equals(nodes[0],p.ids[1]));
        assert(run('GetPortalPoints',id,nodes[0],s.ref(o,'l'),s.ref(o,'r')));
        assert.equal(o.l.x,-2);assert.equal(o.l.z,2);assert.equal(o.r.z,-2);
        assert.equal(run('GetPortalPoints',p.ids[0],p.ids[2],s.ref(o,'l'),s.ref(o,'r')),0);
        assert.equal(path(a,d,~8).status,success|partial);
        assert.equal(path(a,a).ids.length,1);
        if(legacy){
            assert.equal(run('PolygonLocalToWorldMatrix',p.ids[0]).m33,1);
            assert.equal(run('PolygonWorldToLocalMatrix',p.ids[0]).m33,1);
        }else assert.equal(run('GetAreaIndexForNode',p.ids[1]),3);
    });
    test(type+' uses area costs for ray distances and honors writable slices',()=>{
        const {s,run,map,equals}=world({legacy});
        const a=map(-4),d=map(4),o={},path=new Array(2);
        const costs=new Array(32).fill(1);costs[3]=4;
        const h=s.ref(o,'hit');
        assert.equal(run('Raycast',h,path,s.ref(o,'n'),a,d.position,-1,costs),success|more);
        assert.equal(o.n,2);
        assert.equal(o.hit.distance,20);
        assert(!o.hit.hit);
        assert.equal(run('Raycast',h,a,d.position,~8,[]),success);
        assert(o.hit.hit);
        assert.equal(o.hit.position.x,-2);
        assert.throws(()=>run('Raycast',h,a,d.position,-1,[1]));
        const loc=[a,d];
        run('MoveLocations',loc,[d.position,a.position],[~8,-1]);
        assert.equal(loc[0].position.x,-2);
        assert(equals(a,loc[1]));
        assert.throws(()=>run('MoveLocations',loc,[a.position],[-1,-1]));
    });
}

test('A query buffer has its own progress, capacity and disposal',()=>{
    const {path,make,q,s,map,run,call,w,join}=world();
    const a=map(-4),d=map(4);
    const tiny=make(1),short=path(a,d,-1,tiny);
    assert.equal(short.status,success|partial|exhausted);
    assert.equal(short.ids.length,1);
    const x=make(),n={},out=s.ref(n,'used');
    assert.equal(run('BeginFindPath',q,a,d,-1,[]),busy);
    assert.equal(run('BeginFindPath',x,d,a,-1,[]),busy);
    assert.equal(run('ContinueFindPath',q,1,out),busy);
    assert.equal(n.used,1);
    assert.equal(run('ContinueFindPath',x,8,out),success);
    assert.equal(n.used,3);
    assert.equal(run('EndFindPath',q,out),success|partial);
    assert.equal(n.used,2);
    assert.equal(run('EndFindPath',x,out),success);
    assert.equal(n.used,3);
    const alias={...q};
    call(q,'Dispose');
    assert(run('BeginFindPath',alias,a,d,-1,[])&failure);
    assert.equal(run('BeginFindPath',x,a,d,-1,[]),busy);
    join();
    assert(run('ContinueFindPath',x,1,out)&failure);
    assert.equal(n.used,0);
    call(w,'Dispose');
    assert(!call(w,'IsValid'));
    assert.throws(()=>run('MapLocation',a.position,point(1,1,1),0,-1));
});

test('One-way links appear between islands in a path, disappear on removal, and never bridge a ray',()=>{
    const {path,s,map,run,nav,join,equals}=world({linked:true});
    const a=map(-4),d=map(4),info={};
    assert.equal(path(a,d).status,success|partial);
    const link=join(),id=run('GetLinkNode',link);
    assert.equal(run('GetNodeType',id),1);
    const p=path(a,d);
    assert.equal(p.ids.length,3);
    assert(equals(p.ids[1],id));
    assert.equal(path(d,a).status,success|partial);
    assert.equal(path(a,d,~4).status,success|partial);
    assert.equal(run('Raycast',s.ref(info,'hit'),a,d.position,-1,[]),success);
    assert(info.hit.hit);
    assert.equal(info.hit.position.x,-2);
    nav('RemoveLink',link);
    assert(!run('IsValid',id));
    assert(run('IsValid',a.node));
    assert.equal(path(a,d).status,success|partial);
    nav('RemoveAllNavMeshData');
    assert(!run('IsValid',a));
});

test('NativeSlice offsets and query counts leave the rest of a borrowed allocation untouched',()=>{
    const {s,map,run,path}=world(),out={};
    const kind='Unity.Collections.NativeArray`1';
    const data=s.buffers.make(kind,6,3,point(),12);
    const slice={...data,$type:'Unity.Collections.NativeSlice`1',start:2,size:3,owns:false};
    const [start,end]=[map(-4),map(4)];
    const node=path(start,end).ids[1];
    const status=run('GetEdgesAndNeighbors',node,slice,[],[],s.ref(out,'n'),s.ref(out,'count'));
    assert.equal(status,success|more);
    assert.equal(out.n,4);assert.equal(out.count,2);
    for(const i of [0,1,5])assert.equal(s.buffers.get(data,i).x,0);
    for(const i of [2,3,4])assert.equal(Math.abs(s.buffers.get(data,i).x),2);
    s.buffers.dispose(data);
    assert.throws(()=>run('GetEdgesAndNeighbors',node,slice,[],[],s.ref(out,'n'),s.ref(out,'count')));
});

test('Baked link nodes follow their instance and lose validity when the data leaves the world',()=>{
    const {s,nav,run,path,map,equals}=world({linked:true});
    nav('RemoveAllNavMeshData');
    const asset=s.nav.asset(0);
    asset.raw.generatedLinks=[{start:[-3,0,0],end:[3,0,0],area:2,both:true}];
    const instance=nav('AddNavMeshData',asset,point(0,3,0),{x:0,y:0,z:0,w:1});
    const rows=new Array(2);
    assert.equal(run('GetGeneratedLinksCount',instance),1);
    assert.equal(run('GetGeneratedLinkNodes',instance,rows,1,100),0);
    assert.equal(run('GetGeneratedLinkNodes',instance,rows,0,100),1);
    assert.equal(run('GetNodeType',rows[0]),1);
    assert.equal(run('IsValid',map(-4)),0);
    const at=x=>run('MapLocation',point(x,3,0),point(.5,1,.5),0,-1);
    const route=path(at(4),at(-4));
    assert.equal(route.status,success);
    assert.equal(route.ids.length,3);
    assert(equals(route.ids[1],rows[0]));
    nav('RemoveNavMeshData',instance);
    assert.equal(run('GetGeneratedLinksCount',instance),0);
    assert.equal(run('IsValid',rows[0]),0);
    assert.equal(run('IsValid',route.ids[0]),0);
});

test('Two surfaces on one object bind separate agent types and share priority-aware avoidance',()=>{
    const {create,scene}=navigationFixture('walk'),doc=scene();
    doc.nodes=doc.nodes.filter(n=>n.name!=='Probe');
    const floor=doc.nodes.find(n=>n.navSurface),one=floor.navSurface;
    const kind=one.kind,nextType=27;
    const settings=doc.navMesh.settings[0];
    doc.navMesh.settings.push({...settings,agentTypeID:nextType,name:'Wide'});
    const id=doc.navMesh.assets.push({...doc.navMesh.assets[0],agentTypeID:nextType})-1;
    floor.navSurface=[one,{...one,agentTypeID:nextType,navMeshData:{$navAsset:id}}];
    const walker=doc.nodes.find(n=>n.navAgent);
    walker.p=[-2,.0667,0];
    Object.assign(walker.navAgent,{avoidancePriority:70,radius:.5,obstacleAvoidanceType:4});
    doc.nodes.push({...walker,id:23,name:'Guard',p:[2,.0667,.12],
        navAgent:{...walker.navAgent,agentTypeID:nextType,avoidancePriority:25}});
    const {state:s,tick}=create({},doc);
    const rig=s.find('Ground');
    const actor=s.find('Agent').components['AI.NavMeshAgent'],guard=s.find('Guard').components['AI.NavMeshAgent'];
    const call=(c,name,...args)=>s.call(c.$type,name,c,args);
    assert.equal(rig.navParts.length,2);
    assert.equal(rig.components[kind],rig.navParts[0]);
    for(const [i,c] of [actor,guard].entries()){
        assert.equal(call(c,'get_isOnNavMesh'),1);
        assert.equal(call(c,'get_navMeshOwner'),rig.navParts[i]);
        assert.equal(s.decode({$id:floor.id,kind,$ordinal:i}),rig.navParts[i]);
    }
    call(actor,'SetDestination',point(4,0,0));
    call(guard,'SetDestination',point(-4,0,.12));
    let side=0;
    for(let i=0;i<70;i++){
        tick(1,1/60);
        side=Math.max(side,Math.abs(actor.position.z));
        assert(Math.abs(guard.position.z-.12)<.001);
    }
    assert(side>.1,'The less important agent needs to steer around the crossing.');
    s.nav.dispose(rig);
    assert.equal(call(actor,'get_isOnNavMesh'),0);
    assert.equal(call(guard,'get_isOnNavMesh'),0);
});

function detailFloor(update){
    const {create,scene}=navigationFixture('walk'),doc=scene();
    doc.nodes=doc.nodes.filter(n=>n.name!=='Probe');
    const agent=doc.nodes.find(n=>n.name==='Agent');
    agent.p=[-.4,0,.4];
    const raw=doc.navMesh.assets[0];
    raw.vertices=[-1,0,-1,-1,0,1,1,0,1,1,0,-1];
    raw.indices=[0,1,2,0,2,3];
    raw.areas=[0,0];
    raw.polygons=[0,0];
    doc.navMesh.queries=true;
    update?.(raw,doc,agent);
    const {state:s,tick}=create({},doc);
    const actor=s.find('Agent').components['AI.NavMeshAgent'];
    return {s,tick,run:(name,...args)=>s.call(actor.$type,name,actor,args),
        nav:(name,...args)=>s.call('AI.NavMesh',name,null,args)};
}

test('Agent commands respect radius-scaled projection bounds and preserve a valid destination after a miss',()=>{
    for(const radius of [.25,.5,1]){
        const {run,tick,s,nav}=detailFloor();
        run('set_radius',radius);
        run('set_height',6);
        assert.equal(run('Warp',point(-1-20*radius+.001,15*radius-.001)),1);
        assert.equal(run('Warp',point(-1-20*radius-.001,0)),0);
        assert.equal(run('SetDestination',point(1+20*radius-.001,15*radius-.001)),1);
        assert.equal(run('SetDestination',point(0,15*radius+.001)),0);
        run('set_destination',point(1+20*radius+.01));
        const goal=run('get_destination');
        assert.equal(goal.x,1);
        assert.equal(goal.y,0);
        assert.equal(nav('SamplePosition',point(0,2,0),s.ref({},'hit'),.25,-1),0);
        tick(2);
        assert.equal(run('get_hasPath'),1);
        run('set_destination',point(1));
        assert.equal(run('get_pathPending'),0);
        assert.equal(run('get_hasPath'),1);
    }
});

test('Navigation detail affects ground queries without adding path nodes or changing public triangulation',()=>{
    const {s,nav,run}=detailFloor(raw=>{
        raw.detail=[0,-1,0,-1,-1,0,1,0,1,0, 0,-1,0,1,1,0,1,0,1,0,
            0,1,0,1,1,0,-1,0,1,0, 0,1,0,-1,-1,0,-1,0,1,0];
    });
    const out={};
    assert.equal(nav('SamplePosition',point(0,1),s.ref(out,'hit'),.01,-1),1);
    assert.equal(out.hit.position.y,1);
    assert.equal(nav('CalculateTriangulation').indices.length,6);
    assert.equal(run('Warp',point(.6,.4,0)),1);
    assert.ok(Math.abs(run('get_nextPosition').y-.4)<1e-5);
    assert.throws(()=>detailFloor(r=>r.detail=[0,1,2]),/invalid height/);
    assert.throws(()=>detailFloor(r=>r.detail=[0,NaN,0,0,0,0,0,0,0,0]),/invalid height/);
});

test('Baked MapLocation, ground projection and actor placement use separate height channels',()=>{
    function grid(values){
        const raw=Buffer.alloc(13);raw[0]=2;
        values.forEach((v,i)=>raw.writeInt16LE(v,1+i*2));
        return raw.toString('base64');
    }
    const {s,nav,run}=detailFloor(r=>{
        r.heightSamples={0:[grid([0,0,0,0,400,0]),grid([-100,-100,-100,-100,600,-100])]};
    });
    const type=modern+'NavWorld',w=s.call(type,'GetDefaultWorld',null,[]);
    for(const [x,z,y,height] of [[-.5,.5,.2,.25],[-.5,.75,.2,.25],[-1,1,0,-.1],[-.125,.25,.1,.075]]){
        const p=point(x,0,z),out={};
        assert.equal(nav('SamplePosition',p,s.ref(out,'hit'),1,-1),1);
        assert.ok(Math.abs(out.hit.position.y-height)<1e-5);
        const where=s.call(type,'MapLocation',w,[p,point(.005,1,.005),0,-1]);
        assert.ok(Math.abs(where.position.y-y)<1e-5);
        assert.equal(run('Warp',p),1);
        assert.ok(Math.abs(run('get_nextPosition').y-height)<1e-5);
    }
    assert.throws(()=>detailFloor(r=>r.heightSamples={0:['AQ==','']}),/baked height/);
});

test('A short step across a shared seam survives float rounding without walking through area boundaries',()=>{
    const {nav,run,s}=detailFloor(raw=>{
        raw.vertices=[-1,0,-1,-1,0,1,0,0,1,0,0,-1, 0,0,-1,0,0,1,1,0,1,1,0,-1];
        raw.indices=[0,1,2,0,2,3,4,5,6,4,6,7];
        raw.areas=[0,0,3,3];
        raw.polygons=[0,0,1,1];
    });
    for(const x of [0,2e-7,-2e-7]){
        const p=point(x,0,-.2),end=point(.009,0,-.2),out={};
        assert.equal(nav('Raycast',p,end,s.ref(out,'hit'),whole),0);
        assert.ok(Number.isFinite(out.hit.position.x)&&Math.abs(out.hit.position.x-end.x)<1e-6);
        assert.equal(nav('Raycast',p,end,s.ref(out,'hit'),1),1);
        assert.equal(out.hit.mask,1<<3);
        assert.ok(Math.abs(out.hit.position.x)<1e-6);
        assert.equal(run('Warp',p),1);
        run('Move',point(.009));
        assert.ok(run('get_nextPosition').x>.0089);
    }
    const out={};
    assert.equal(nav('Raycast',point(.9999998),point(1.01),s.ref(out,'hit'),whole),1);
    assert.equal(out.hit.mask,0);
    assert.ok(Math.abs(out.hit.position.x-1)<1e-6);
});

for(const legacy of [false,true])test((legacy?'NavMeshQuery':'NavWorld')+' exposes the same wide link to every connected polygon',()=>{
    for(const dir of [1,-1]){
        // One bidirectional link touches two separate ledges at the
        // near end. Unity 6000.7.1f1 permits a crossing along that end.
        const rows=[[-6,-2,0,-2,-.35],[-6,-2,0,.4,2],[2,6,0,-2,2]];
        const {nav,path,map,call,s,run}=world({legacy,rows});
        nav('AddLink',{startPosition:point(-3*dir),endPosition:point(3*dir),area:2,
            agentTypeID:0,width:4,bidirectional:true,costModifier:-1});
        const a=map(-4,-1),b=map(-4,1),c=map(4,1);
        for(const [src,dest]of [[a,c],[b,c],[c,a],[c,b],[a,b],[b,a]]){
            const r=path(src,dest);
            assert.equal(r.status,success);assert.equal(r.ids.length,3);
            // Direction follows the query, even on a crossing between
            // two ledges connected to the same end of the link.
            for(let j=0;j<2;j++){
                const forward={},back={};
                assert(run('GetPortalPoints',r.ids[j],r.ids[j+1],s.ref(forward,'l'),s.ref(forward,'r')));
                assert(run('GetPortalPoints',r.ids[j+1],r.ids[j],s.ref(back,'l'),s.ref(back,'r')));
                assert.deepEqual(forward.l,back.r);
                assert.deepEqual(forward.r,back.l);
                assert.equal(forward.l.z>forward.r.z,j===0?src!==c:dest===c);
            }
        }
        const p=s.call('AI.NavMeshPath','.ctor',null,[]);
        assert.equal(nav('CalculatePath',point(-4,0,-1),point(-4,0,1),whole,p),1);
        assert.equal(call(p,'get_status'),0);
        const cs=call(p,'get_corners');
        assert.equal(cs.length,4);
        for(const [i,x] of [[1,-.337255],[2,.4]]){
            assert(Math.abs(cs[i].x+3)<1e-5);
            assert(Math.abs(cs[i].z-x)<1e-5,cs[i].z+' on ledge '+i);
        }
        assert.equal(nav('CalculatePath',point(-4,0,-1),point(-4,0,1),whole&~4,p),1);
        assert.equal(call(p,'get_status'),1);
    }
});
