import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {navigationFixture,navigationMotion} from '../tools/navigation-motion.mjs';

const v=(x=0,y=0,z=0)=>({x,y,z});
const platform=(x=0,z=0,a=10,b=5,y=0,area=0)=>({
    points:[[x-a,y,z-b],[x-a,y,z+b],[x+a,y,z+b],[x+a,y,z-b]],area
});
const banks=()=>[platform(-4,0,1.5,4),platform(4,0,1.5,4)];
const near=(x,y,tolerance=.00001)=>assert.ok(Math.abs(x-y)<tolerance,x+' expected '+y);

function scene(tiles=[platform()],extras=[],options={},setup=()=>{}){
    const {create,scene}=navigationFixture('walk');
    const doc=scene();
    doc.nodes=doc.nodes.filter(n=>n.name!=='Probe');
    const agent=doc.nodes.find(n=>n.name==='Agent');
    agent.p=[-4,0,0];
    Object.assign(agent.navAgent,options);
    doc.nodes.push(...extras.map((e,i)=>({id:i+5,active:true,parent:0,layer:0,name:'Extra'+i,p:[0,0,0],
        q:[0,0,0,1],s:[1,1,1],...e})));
    const raw=doc.navMesh.assets[0];
    raw.vertices=tiles.flatMap(t=>t.points.flat());
    raw.indices=tiles.flatMap((t,i)=>[0,1,2,0,2,3].map(n=>i*4+n));
    raw.areas=tiles.flatMap(t=>[t.area,t.area]);
    setup(doc,agent,raw);
    const {state,tick}=create({},doc);
    const nav=(name,...args)=>state.call('AI.NavMesh',name,null,args);
    const actor=state.find('Agent').components['AI.NavMeshAgent'];
    const run=(name,...args)=>state.call('AI.NavMeshAgent',name,actor,args);
    const obs=(name,...args)=>state.call('AI.NavMeshObstacle',name,state.find('Extra0').components['AI.NavMeshObstacle'],args);
    const route=(start=v(-4),end=v(4),mask=-1)=>{
        const path=state.call('AI.NavMeshPath','.ctor',null,[]);
        nav('CalculatePath',start,end,mask,path);
        return path;
    };
    const link=(width=0,bidirectional=false,area=2)=>nav('AddLink',{startPosition:v(-3),endPosition:v(3),
        width,area,bidirectional,agentTypeID:0,costModifier:-1});
    return {state,tick,nav,actor,run,obs,route,link};
}

test('Exported C# queries, point and wide links, placements, masks and costs match Unity',()=>{
    const {create,reference}=navigationFixture('nav');
    const {tick,script}=create();
    tick(3);
    const results=script('NavProbe').results;
    assert.equal(reference.length,898);
    assert.equal(results.length,reference.length);
    results.forEach((n,i)=>near(n,reference[i],.00001));
});

test('Replay every frame of acceleration, braking, short requests and pauses in Play Mode',()=>{
    const reference=JSON.parse(readFileSync('Validation/navigation-motion.json'));
    assert.equal(reference.frames,3590);
    assert.equal(reference.runs,25);
    assert.deepEqual(navigationMotion(),reference);
});

test('Two agents avoid each other, detour around a moving obstacle and find the reopened straight route',()=>{
    const {create,reference}=navigationFixture('crossing');
    assert.equal(reference.length,3);
    for(const hz of [15,20,24,30,45,60,72,90,120]){
        const {tick,script}=create();
        const g=script('CrossingProbe');
        for(let i=0;i<12*hz&&g.stage!==5;i++)tick(1,1/hz);
        assert.equal(g.stage,5,hz+' Hz');
        const observed=[hz,g.stage,g.spacing,g.swerve,g.detour,+g.accepted,+g.blocked,+g.opened,+g.carved,+g.bypassed];
        assert.ok(g.spacing>=1&&g.spacing<1.03);
        assert.ok(g.swerve>.4&&g.detour>1.5);
        assert.deepEqual(observed.slice(5),[1,1,1,1,1]);
        const unity=reference.find(r=>r[0]===hz);
        if(unity){
            assert.deepEqual(observed.slice(5),unity.slice(5));
            near(g.spacing,unity[2],.01);
            near(g.swerve,unity[3],.06);
            near(g.detour,unity[4],.08);
        }
    }
});

test('Stitched tile edges handle T-junctions, gentle height changes and a blocked side',()=>{
    const {route,run,tick,actor}=scene([platform(-3,0,3,4),platform(3,-2,3,2,.25),platform(3,2,3,2,.25,3)]);
    assert.equal(route(v(-4),v(4,0,-2)).status,0);
    assert.equal(route(v(-4),v(4,0,2),1).status,2);
    run('SetDestination',v(4,0,-2));
    tick(260);
    near(actor.position.x,4);near(actor.position.y,.25);near(actor.position.z,-2);
    assert.ok(actor.sample.cell.mid.x>0);
    const gap=scene([platform(-3,0,3,4),platform(3,0,3,4,1.4)]);
    assert.equal(gap.route(v(-4),v(4,1.4)).status,1);
});

test('Travel follows the baked floor on a ramp then returns to flat ground',()=>{
    const ramp=platform(0,0,2,2);
    for(const p of ramp.points)p[1]=p[0]/2+1;
    const {run,actor,tick}=scene([platform(-4,0,2,2),ramp,platform(4,0,2,2,2)]);
    assert.equal(run('SetDestination',v(4,2)),1);
    let samples=0;
    for(let i=0;i<300;i++){
        tick();
        const {x,y}=actor.position;
        near(y,Math.max(0,Math.min(2,x/2+1)));
        if(Math.abs(x)<2)samples++;
    }
    assert.ok(samples>30);
    near(actor.position.x,4);
});

test('Wide links respect travel direction, width, activation, masks and the approach to either side',()=>{
    const {nav,route,link}=scene(banks());
    assert.equal(route().status,1);
    const key=link(2);
    assert.equal(route().status,0);
    assert.equal(route(v(4),v(-4)).status,1);
    assert.equal(route(v(-4),v(4),1).status,1);
    for(const [z,end,a,b] of [[.35,.35,.35,.35],[.35,-.35,.2625,-.2625],[2.5,-2.5,1,-1]]){
        const path=route(v(-4,0,z),v(4,0,end));
        assert.equal(path.corners.length,4);
        near(path.corners[1].z,a);near(path.corners[2].z,b);
    }
    nav('SetLinkActive',key,0);assert.equal(route().status,1);
    nav('SetLinkActive',key,1);assert.equal(route().status,0);
    nav('RemoveLink',key);assert.equal(route().status,1);
    assert.equal(nav('IsLinkValid',key),0);
});

test('Starting on a manual link reserves it, completing it releases the occupant',()=>{
    const {nav,run,link,tick,actor}=scene(banks(),[],{autoTraverseOffMeshLink:false});
    const key=link();
    assert.equal(run('Warp',v(-3)),1);
    run('SetDestination',v(4));
    tick(30);
    assert.equal(run('get_isOnOffMeshLink'),1);
    assert.equal(nav('IsLinkOccupied',key),1);
    const arc=run('get_currentOffMeshLinkData');
    assert.ok(arc.valid&&arc.activated);
    near(arc.startPos.x,-3);near(arc.endPos.x,3);
    run('CompleteOffMeshLink');
    assert.equal(nav('IsLinkOccupied',key),0);
    tick(180);
    near(actor.position.x,4);
    assert.equal(run('get_hasPath'),0);
});

test('Public paths and agent steering cross open seams but preserve exclusions and area prices',()=>{
    // A midpoint search can choose a different sequence of polygons
    // than a straight line between the ends.
    const grid=area=>Array.from({length:25},(_,i)=>
        platform((i%5-2)*2,(Math.floor(i/5)-2)*2,1,1,0,i===12?area:0));
    const start=v(-4,0,-3),end=v(4,0,1);
    const open=scene(grid(0));
    assert.deepEqual(structuredClone(open.route(start,end).corners),[start,end]);
    assert.equal(open.run('Warp',start),1);
    assert.equal(open.run('SetDestination',end),1);
    open.tick(1);
    near(open.run('get_remainingDistance'),Math.hypot(8,4));
    near(open.run('get_steeringTarget').x,4);

    const priced=scene(grid(3));
    const restricted=priced.route(start,end,1);
    assert.equal(restricted.status,0);
    assert.ok(restricted.corners.length>2);
    priced.run('SetAreaCost',3,50);
    priced.run('Warp',start);priced.run('SetDestination',end);
    priced.tick(1);
    assert.ok(priced.run('get_path').corners.length>2);
    assert.ok(priced.run('get_remainingDistance')>Math.hypot(8,4));
});

test('An animated wide jump hands the Transform back on the next simulation step',()=>{
    for(const dt of [1/30,1/60]){
        const {state,run,nav,actor,link,tick}=scene(banks(),[],{baseOffset:.8,radius:.4,
            speed:3.5,acceleration:8,autoTraverseOffMeshLink:false,obstacleAvoidanceType:0});
        const key=link(2);
        run('Warp',v(-5,0,-.65));
        run('SetDestination',v(4,0,.85));
        for(let i=0;i<90&&!run('get_isOnOffMeshLink');i++)tick(1,dt);
        const entry=run('get_velocity'),arc=run('get_currentOffMeshLinkData');
        assert.ok(entry.x>3&&arc.valid);
        near(arc.endPos.z,actor.position.z);
        assert.equal(nav('IsLinkOccupied',key),1);
        const pose=v(2.7,1.5,-.4);
        state.move(actor.$node,pose);
        tick(2,dt);
        near(run('get_velocity').x,0);
        near(run('get_nextPosition').x,pose.x);
        run('CompleteOffMeshLink');
        assert.equal(nav('IsLinkOccupied',key),0);
        assert.equal(run('get_isOnOffMeshLink'),0);
        near(actor.$node.p.x,pose.x);near(actor.$node.p.y,pose.y);
        near(run('get_nextPosition').x,arc.endPos.x);
        near(run('get_nextPosition').y,arc.endPos.y+.8);
        near(run('get_steeringTarget').x,4);
        tick(1,dt);
        near(actor.$node.p.x,arc.endPos.x+entry.x*dt);
        near(actor.$node.p.z,arc.endPos.z+entry.z*dt);
        near(actor.$node.p.y,.8);
        // Clearing the route must not erase the in-flight motor command.
        const released=run('get_velocity');
        run('ResetPath');
        assert.equal(run('get_hasPath'),0);
        near(run('get_velocity').x,released.x);
        tick(1,dt);
        const coast=run('get_velocity');
        assert.ok(coast.x>3);
        near(run('get_desiredVelocity').x,0);
        const speed=p=>Math.hypot(p.x,p.z);
        tick(1,dt);
        near(speed(run('get_velocity')),speed(coast)-8*dt);
        tick(30,dt);
        near(speed(run('get_velocity')),0);
    }
});

test('A detached animated link updates the navigation position without writing to the rig',()=>{
    const {actor,run,link,tick}=scene(banks(),[],{updatePosition:false,autoTraverseOffMeshLink:false});
    link();
    run('Warp',v(-3));run('SetDestination',v(4));
    tick(2);
    run('CompleteOffMeshLink');
    near(run('get_nextPosition').x,3);near(actor.$node.p.x,-3);
    tick(180);
    near(run('get_nextPosition').x,4);near(actor.$node.p.x,-3);
    run('set_updatePosition',1);
    near(actor.$node.p.x,-3);
    tick();
    near(actor.$node.p.x,4);
});

test('A partial request can resume when a link is activated, even after reaching the bank',()=>{
    const {nav,run,link,tick,actor}=scene(banks());
    const key=link();
    nav('SetLinkActive',key,0);
    tick();
    run('SetDestination',v(4));tick(180);
    assert.equal(run('get_pathStatus'),1);
    near(actor.position.x,-2.5);
    nav('SetLinkActive',key,1);
    tick(300);
    near(actor.position.x,4);
    assert.equal(run('get_pathStatus'),0);
});

test('Updating an obstacle changes the hole, delays carving until stationary and restores floor on disable',()=>{
    const {obs,route,state,tick}=scene(undefined,[{navObstacle:{shape:1,size:[2,2,2],carving:true,carvingTimeToStationary:.3}}]);
    const gate=state.find('Extra0');
    const direct=()=>route().corners.length===2;
    assert.ok(!direct());
    state.move(gate,v(1));tick(2);
    assert.ok(direct());
    tick(30);assert.ok(!direct());
    obs('set_shape',0);obs('set_radius',.8);
    const path=route();
    assert.ok(path.corners.length>=4);
    obs('set_carving',false);assert.ok(direct());
    obs('set_carving',true);assert.ok(!direct());
    state.call('Behaviour','set_enabled',gate.components['AI.NavMeshObstacle'],[0]);
    assert.ok(direct());
});

test('Detached position, Move, base offset, Warp and manual velocity stay on the registered floor',()=>{
    const {run,tick,actor}=scene(undefined,[],{baseOffset:.25,updatePosition:false});
    run('SetDestination',v(4));tick(300);
    near(actor.$node.p.x,-4);near(run('get_nextPosition').x,4);
    run('set_updatePosition',1);
    near(actor.$node.p.x,-4);
    tick();
    near(actor.$node.p.x,4);near(actor.$node.p.y,.25);
    run('Move',v(20,0,1));near(actor.$node.p.x,10);near(actor.$node.p.z,1);
    assert.equal(run('Warp',v(100)),0);
    assert.equal(run('Warp',v(1)),1);
    run('set_velocity',v(6));tick();near(actor.position.x,1.1);
});

test('A surface can be offset and tilted in XR without changing queries or agent ownership',()=>{
    const {actor,run,route,tick}=scene(undefined,[],{},(doc,agent)=>{
        const ground=doc.nodes.find(n=>n.navSurface);
        ground.q=[0,0,Math.SQRT1_2,Math.SQRT1_2];
        ground.p=[7,9,2];agent.p=[7,5,2];
    });
    assert.equal(route(v(7,5,2),v(7,13,2)).status,0);
    assert.equal(run('get_navMeshOwner').$node.name,'Ground');
    run('SetDestination',v(7,13,2));tick(270);
    near(actor.position.x,7);near(actor.position.y,13);near(actor.position.z,2);
});

test('Invalid area, price and geometry fail before producing a path',()=>{
    const {nav}=scene();
    assert.throws(()=>nav('SetAreaCost',-1,2),/area/);
    assert.throws(()=>nav('SetAreaCost',2,NaN),/cost/);
    assert.throws(()=>scene(undefined,[],{},(doc,agent,raw)=>{raw.indices[0]=867}),/triangle/);
});

test('Automatic link entry, occupancy, landing and resumption follow twelve Unity Play Mode captures',()=>{
    const data=JSON.parse(readFileSync('Validation/Fixtures/walk/links.json'));
    assert.equal(data.runs.length,12);
    let frames=0;
    for(const r of data.runs){
        const tiles=[platform(-6,0,4.35,3.4),platform(6,0,4.35,3.4)];
        const {run,nav,actor,tick}=scene(tiles,[],{speed:r.speed,acceleration:18,
            radius:r.radius,updateRotation:false,obstacleAvoidanceType:0});
        const key=nav('AddLink',{startPosition:v(-r.distance/2),endPosition:v(r.distance/2),
            width:r.width,area:2,bidirectional:true,agentTypeID:0,costModifier:1});
        tick(2,1/r.hz);
        assert.equal(run('Warp',v(-r.approach)),1);
        assert.equal(run('SetDestination',v(data.goal)),1);
        for(let j=0;j<r.frames.length;j+=8){
            if(j)tick(1,1/r.hz);
            const result=[actor.position.x,run('get_velocity').x,run('get_remainingDistance'),run('get_steeringTarget').x,
                run('get_hasPath'),run('get_pathPending'),run('get_isOnOffMeshLink'),nav('IsLinkOccupied',key)];
            result.forEach((x,k)=>{
                const n=r.frames[j+k];
                const expected=k>=4?n:n===2147483647?Infinity:n/data.scale;
                const detail=r.hz+' Hz frame '+j/8+' '+data.fields[k];
                if(k>=4||expected===Infinity)assert.equal(x,expected,detail);
                // The wide link can steer slightly off axis at the tile seam.
                else near(x,expected,r.width&&k===0?.0017:r.width&&k===1?.024:.0001);
            });
            frames++;
        }
    }
    assert.equal(frames,2273);
});

test('Repeated target updates and pausing mid-air do not orphan an occupied link',()=>{
    const {run,tick,actor,link,nav}=scene(banks());
    const key=link();
    for(let i=0;i<100&&!run('get_isOnOffMeshLink');i++){
        run('SetDestination',v(4));tick();
    }
    assert.equal(nav('IsLinkOccupied',key),1);
    const x=actor.position.x;
    run('set_isStopped',1);
    tick(12);
    near(actor.position.x,x);near(run('get_velocity').x,0);
    run('set_isStopped',0);
    for(let i=0;i<10;i++){run('SetDestination',v(4,0,2));tick()}
    tick(160);
    assert.equal(nav('IsLinkOccupied',key),0);
    near(actor.position.x,4);near(actor.position.z,2);
});

test('Agent profiles and debug options are value copies in a per-world registry',()=>{
    const {state,nav}=scene();
    const count=nav('GetSettingsCount'),first=nav('GetSettingsByIndex',0);
    const create=()=>nav('CreateSettings');
    const a=create(),b=create();
    const name=s=>nav('GetSettingsNameFromID',s.agentTypeID);
    assert.equal(name(a),'New Agent');
    assert.equal(name(b),'New Agent 1');
    assert.notEqual(a.agentTypeID,b.agentTypeID);
    assert.equal(nav('GetSettingsCount'),count+2);
    assert.equal(nav('GetSettingsByIndex',count).agentTypeID,a.agentTypeID);
    assert.equal(scene().nav('GetSettingsCount'),count);
    assert.equal(a.tileSize,256);near(a.agentClimb,.4);near(a.agentRadius,.5);
    const debug='AI.NavMeshBuildDebugSettings',type='AI.NavMeshBuildSettings';
    const flags=state.call(debug,'.ctor',null,[]);
    state.call(debug,'set_flags',flags,[7]);
    state.call(type,'set_debug',a,[flags]);
    state.call(debug,'set_flags',flags,[1]);
    const copy=state.call(type,'get_debug',a,[]);
    assert.equal(state.call(debug,'get_flags',copy,[]),7);
    copy.flags=0;
    assert.equal(a.debug.flags,7);
    a.agentRadius=.9;
    const other=nav('GetSettingsByID',a.agentTypeID);
    near(other.agentRadius,.5);assert.equal(other.debug.flags,0);
    nav('RemoveSettings',a.agentTypeID);
    nav('RemoveSettings',a.agentTypeID);
    assert.equal(name(a),'');assert.equal(nav('GetSettingsByIndex',count).agentTypeID,b.agentTypeID);
    const unknown=nav('GetSettingsByID',a.agentTypeID);
    assert.equal(unknown.agentTypeID,-1);near(unknown.agentHeight,2);near(unknown.agentRadius,.5);
    const c=create();
    assert.equal(name(c),'New Agent');assert.notEqual(c.agentTypeID,a.agentTypeID);
    nav('RemoveSettings',b.agentTypeID);nav('RemoveSettings',c.agentTypeID);
    assert.equal(nav('GetSettingsCount'),count);
    assert.deepEqual(nav('GetSettingsByIndex',0),first);
    for(const [key,high] of [['pathfindingIterationsPerFrame',1200000],['avoidancePredictionTime',1024]]){
        nav('set_'+key,-1);assert.equal(nav('get_'+key),0);
        nav('set_'+key,high);assert.equal(nav('get_'+key),high);
    }
});

test('Build validation uses voxel resolution, discrete steps, tile limits and bounds without rebuilding',()=>{
    const {nav,state}=scene();
    const profile=nav('CreateSettings');
    const report=(override={},y=20)=>state.call('AI.NavMeshBuildSettings','ValidationReport',
        {...profile,...override},[{size:v(100,y,100)}]);
    assert.equal(report().length,0);
    assert.equal(report({agentRadius:0}).length,1);
    assert.equal(report({agentHeight:0}).length,3);
    assert.equal(report({agentClimb:.1}).length,1);
    assert.match(report({agentClimb:.1})[0],/26\.565/);
    assert.equal(report({tileSize:8}).length,0);
    for(const t of [15,16,1024,1025])
        assert.equal(report({overrideTileSize:true,tileSize:t}).length,+(t<16||t>1024));
    assert.equal(report({overrideVoxelSize:true,voxelSize:.001}).length,4);
    assert.equal(report({overrideVoxelSize:true,voxelSize:1}).length,2);
    assert.equal(report({overrideVoxelSize:true,voxelSize:.25,agentClimb:.6}).length,0);
    assert.equal(report({},8192).length,1);
    assert.equal(report().length,0);
});

test('Box and capsule setters share extents, survive scale and recarve a raised gate',()=>{
    const {obs,route,state,run}=scene(undefined,[{navObstacle:{carving:true},p:[0,3,0]}]);
    const dimensions=(x,y,z)=>{
        const size=obs('get_size');
        near(size.x,x);near(size.y,y);near(size.z,z);
        near(obs('get_height'),y/2);near(obs('get_radius'),x/2);
    };
    dimensions(1,1,1);
    assert.equal(route().corners.length,2);
    obs('set_size',v(2,3,4));dimensions(2,3,4);
    obs('set_radius',.8);dimensions(1.6,3,1.6);
    obs('set_shape',1);dimensions(1.6,3,1.6);
    assert(route().corners.length>2);
    obs('set_height',1);dimensions(1.6,1,1.6);
    assert.equal(route().corners.length,2);
    obs('set_shape',0);dimensions(1,2,1);
    obs('set_size',v(1,5,3));dimensions(1,5,3);
    obs('set_size',v(3,5,1));dimensions(3,5,1);
    obs('set_radius',.7);dimensions(1.4,5,1.4);
    assert(route().corners.length>2);
    obs('set_height',1);assert.equal(route().corners.length,2);
    obs('set_shape',1);dimensions(1,1,1);
    obs('set_size',v(-2,-3,-4));dimensions(-2,-3,-4);
    obs('set_height',-1);obs('set_radius',-1);dimensions(.00002,.00001,.00002);
    for(const key of ['radius','height','speed','angularSpeed','acceleration','stoppingDistance','avoidancePriority']){
        run('set_'+key,-1);near(run('get_'+key),(key==='radius'||key==='height') ? .00001 : 0);
    }
    run('set_avoidancePriority',170);assert.equal(run('get_avoidancePriority'),99);
    obs('set_size',v(1,1,1));
    const gate=state.find('Extra0');
    state.call('Transform','set_localScale',state.component(gate,'Transform'),[v(1,4,1)]);
    obs('set_center',v());
    assert(route().corners.length>2);
});

test('A tilted gate can cut a horizontal route with its vertical axis',()=>{
    const {route,obs}=scene(undefined,[{
        navObstacle:{shape:1,carving:true,size:[.3,5,.3]},p:[0,0,1.8],q:[Math.SQRT1_2,0,0,Math.SQRT1_2]
    }]);
    assert(route().corners.length>2);
    obs('set_height',.3);
    assert.equal(route().corners.length,2);
    obs('set_shape',0);obs('set_radius',.15);obs('set_height',5);
    assert(route().corners.length>2);
});

test('Queued agents use the world expansion limit. A chase retains work and a reset drops it',()=>{
    const tiles=Array.from({length:16},(_,i)=>platform(i-7.5,0,.5,3));
    const {nav,run,tick,actor,route}=scene(tiles);
    nav('set_pathfindingIterationsPerFrame',0);
    run('SetDestination',v(5.2));
    tick(3);
    assert.equal(run('get_pathPending'),1);
    assert.equal(run('get_hasPath'),0);
    // Synchronous path queries do not borrow the agents' time slice.
    assert.equal(route(v(-4),v(5.2)).status,0);
    nav('set_pathfindingIterationsPerFrame',1);
    for(let i=0;i<5;i++){tick();assert.equal(run('get_pathPending'),1)}
    run('ResetPath');tick(20);
    assert.equal(run('get_pathPending'),0);assert.equal(run('get_hasPath'),0);
    near(actor.position.x,-4);
    let goal;
    for(let i=0;i<20;i++){
        goal=v(5.1+i*.01,0,-.8+i*.06);
        run('SetDestination',goal);tick();
        if(run('get_hasPath'))break;
    }
    assert.equal(run('get_hasPath'),1);assert.equal(run('get_pathPending'),0);
    const last=run('get_path').corners.at(-1);
    near(last.x,goal.x);near(last.z,goal.z);
    run('SetDestination',v(-6.5));tick();
    assert.equal(run('get_pathPending'),1);
    run('SetDestination',v(2.5));tick(340);
    near(actor.position.x,2.5);near(actor.position.z,0);
});

test('Moving sideways exposes a hidden corridor bend, then cuts across the open apron',()=>{
    const floor=[-1,1].flatMap(j=>[-1,1].map(i=>platform(i*7.25,j*4.25,7.25,4.25,.06666667)));
    const {run,tick,actor}=scene(floor,[],{speed:3.5,angularSpeed:120,acceleration:8,obstacleAvoidanceType:4},
        (_,n)=>{n.p=[-5,0,0];n.q=[0,0,0,1]});
    run('set_baseOffset',.75);
    near(actor.$node.p.y,.81666667);
    tick(2,1/30);
    run('SetDestination',v(5));
    assert.equal(run('get_pathPending'),1);
    tick(4,1/30);
    const old=run('get_path');
    run('Move',v(.4,.3,.2));
    assert.equal(old.corners.length,2);
    assert.equal(run('get_path').corners.length,3);
    near(run('get_steeringTarget').x,5);
    tick(1,1/30);
    near(run('get_steeringTarget').x,0);
    near(run('get_steeringTarget').z,0);
    tick(15,1/30);
    near(run('get_steeringTarget').x,5);
    assert.equal(run('get_path').corners.length,2);
    run('set_nextPosition',v(1,1,.7));
    near(run('get_remainingDistance'),Math.hypot(4,.7));
    run('set_updatePosition',0);
    run('Warp',v(2,0,-1));
    near(actor.$node.p.y,0);near(run('get_nextPosition').y,.81666667);
    run('Move',v(0,0,1));
    near(run('get_destination').z,0);
    near(actor.$node.p.z,-1);
    run('set_updatePosition',1);
    near(actor.$node.p.z,-1);
    tick();
    near(actor.$node.p.z,0);
});

test('A changing target cannot starve the next route on a one-polygon budget',()=>{
    const tiles=Array.from({length:16},(_,i)=>platform(i-7.5,0,.5,3));
    const {nav,state,tick,actor,run}=scene(tiles,[{p:[-4,0,2],navAgent:{obstacleAvoidanceType:0}}],
        {obstacleAvoidanceType:0},(_,n)=>{n.p[2]=-2});
    const second=state.find('Extra0').components['AI.NavMeshAgent'];
    const other=(method,...args)=>state.call('AI.NavMeshAgent',method,second,args);
    nav('set_pathfindingIterationsPerFrame',1);
    assert.equal(run('SetDestination',v(5.2,0,-2)),1);
    assert.equal(other('SetDestination',v(5.2,0,2)),1);
    tick();
    assert.equal(run('get_pathPending'),1);
    assert.equal(other('get_pathPending'),1);
    for(let i=0;i<60&&other('get_pathPending');i++){
        run('SetDestination',v(i%2?5.2:7.2,0,-2));
        tick();
    }
    assert.equal(other('get_pathPending'),0);
    assert.equal(other('get_hasPath'),1);
    assert.equal(run('get_pathPending'),1);
    near(actor.position.x,-4);
    nav('set_pathfindingIterationsPerFrame',0);
    other('ResetPath');tick(5);
    assert.equal(other('get_hasPath'),0);
    assert.equal(run('get_pathPending'),1);
    assert.equal(run('Warp',v(0,0,-2)),1);
    assert.equal(run('get_pathPending'),0);
    nav('set_pathfindingIterationsPerFrame',100);
    tick(3);
    near(actor.position.x,0);assert.equal(run('get_hasPath'),0);
});

test('Queued work survives a budget pause without consuming the synchronous path or reviving cancelled actors',()=>{
    const tiles=Array.from({length:28},(_,i)=>platform(i-13.5,0,.5,5));
    const {nav,state,tick,actor,run}=scene(tiles,[{p:[-4.1,0,2],navAgent:{}},{p:[-4.1,0,-2],navAgent:{}}]);
    const agents=[actor,...[0,1].map(i=>state.find('Extra'+i).components['AI.NavMeshAgent'])];
    const command=(i,m,...a)=>state.call('AI.NavMeshAgent',m,agents[i],a);
    nav('set_pathfindingIterationsPerFrame',3);
    for(let i=0;i<3;i++)assert.equal(command(i,'SetDestination',v(10.3,0,i===0?0:i===1?2:-2)),1);
    tick(3);
    for(const a of agents)assert(a.search);
    const path=state.call('AI.NavMeshPath','.ctor',null,[]);
    nav('set_pathfindingIterationsPerFrame',0);
    assert.equal(run('CalculatePath',v(-10.2),path),1);
    assert.equal(run('SetPath',path),1);
    assert.equal(run('get_pathPending'),0);
    command(1,'ResetPath');tick(30);
    assert.equal(command(2,'get_pathPending'),1);
    nav('set_pathfindingIterationsPerFrame',80);tick(2);
    assert.equal(command(1,'get_pathPending'),0);
    assert.equal(command(1,'get_hasPath'),0);
    assert.equal(command(2,'get_hasPath'),1);
    assert.equal(command(2,'get_pathPending'),0);
    near(run('get_destination').x,-10.2);
});

test('Queued destinations coalesce within a frame, and changing a filter marks only a live path stale',()=>{
    const {nav,state,tick,actor,run}=scene(banks(),[{p:[4,0,0],navAgent:{}}],{autoRepath:false});
    const friend=state.find('Extra0').components['AI.NavMeshAgent'];
    const other=(method,...args)=>state.call('AI.NavMeshAgent',method,friend,args);
    const bridge=nav('AddLink',{startPosition:v(-3),endPosition:v(3),area:2,width:0,bidirectional:true,agentTypeID:0,costModifier:-1});
    tick();
    run('set_isStopped',1);
    run('SetDestination',v(3.75));run('SetDestination',v(4.5));
    assert.equal(run('get_pathPending'),1);
    near(run('get_destination').x,3.75);
    tick();
    near(run('get_destination').x,4.5);
    assert.equal(run('get_hasPath'),1);
    assert.equal(run('get_isPathStale'),0);
    run('SetAreaCost',2,3);
    other('SetAreaCost',2,5);
    assert.equal(run('get_isPathStale'),1);
    assert.equal(other('get_isPathStale'),0);
    nav('SetAreaCost',2,4);
    assert.equal(run('GetAreaCost',2),4);
    assert.equal(other('GetAreaCost',2),4);
    run('ResetPath');
    assert.equal(run('get_isStopped'),0);
    assert.equal(run('get_isPathStale'),0);
    assert.equal(run('get_hasPath'),0);
    near(actor.position.x,-4);
    nav('SetLinkActive',bridge,0);
    assert.equal(run('get_isPathStale'),1);
    assert.equal(other('get_isPathStale'),1);
    tick();
    assert.equal(run('get_isPathStale'),0);
    assert.equal(other('get_isPathStale'),0);
});

test('Disabling a required link trims the path to the reachable bank with automatic retries off',()=>{
    const {nav,tick,link,run}=scene(banks(),[],{autoRepath:false},(_,agent)=>{agent.p[0]=-5});
    const ferry=link();
    run('SetDestination',v(4));tick(2);
    assert.equal(run('get_pathStatus'),0);
    assert.equal(run('get_isOnOffMeshLink'),0);
    nav('SetLinkActive',ferry,0);
    assert.equal(run('get_isPathStale'),1);
    tick();
    assert.equal(run('get_pathStatus'),1);
    near(run('get_destination').x,-2.5);
    tick(200);
    near(run('get_nextPosition').x,-2.5);
    nav('SetLinkActive',ferry,1);
    tick(200);
    near(run('get_nextPosition').x,-2.5);
});

test('Link search spends a separate expansion on the crossing and releases its pending state',()=>{
    const {nav,run,tick,link}=scene(banks(),[],{autoTraverseOffMeshLink:false});
    link(2);nav('set_pathfindingIterationsPerFrame',1);
    run('SetDestination',v(4));
    tick();assert.equal(run('get_pathPending'),1);
    tick();assert.equal(run('get_pathPending'),1);
    tick();assert.equal(run('get_pathPending'),0);assert.equal(run('get_hasPath'),1);
});

test('A snapshot taken in flight starts on the receiving bank and survives completion and ClearCorners',()=>{
    const {nav,run,tick,link,state}=scene(banks(),[],{autoTraverseOffMeshLink:false});
    const get=(p,name='get_corners',...args)=>state.call('AI.NavMeshPath',name,p,args);
    const id=link(2);
    run('SetDestination',v(4,0,.4));
    for(let n=0;n<60&&!run('get_isOnOffMeshLink');n++)tick();
    assert.equal(run('get_isOnOffMeshLink'),1);
    const edge=run('get_currentOffMeshLinkData'),snap=run('get_path'),p=get(snap);
    assert.equal(p.length,2);
    near(p[0].x,edge.endPos.x);near(p[0].z,edge.endPos.z);
    const buf=[null];assert.equal(get(snap,'GetCornersNonAlloc',buf),1);
    near(buf[0].x,edge.endPos.x);buf[0].x=0;p[0].x=1;
    run('CompleteOffMeshLink');tick(5);
    nav('RemoveLink',id);
    near(get(snap)[0].x,edge.endPos.x);
    get(snap,'ClearCorners');
    assert.equal(get(snap).length,0);
    assert.equal(get(snap,'GetCornersNonAlloc',buf),0);
    assert.equal(buf[0].x,0);
});

test('One straight segment crosses two wide links at all four portal points',()=>{
    const {nav,route,state}=scene([platform(-4,0,1.1,3),platform(0,0,1.1,3),platform(4,0,1.1,3)]);
    for(const x of [-2,2])nav('AddLink',{startPosition:v(x-1.25),endPosition:v(x+1.25),
        width:3,area:2,bidirectional:true,agentTypeID:0,costModifier:-1});
    for(const d of [1,-1]){
        const path=route(v(-4*d,0,-.8*d),v(4*d,0,.8*d));
        assert.equal(path.status,0);
        const get=(name,...args)=>state.call('AI.NavMeshPath',name,path,args);
        const corners=get('get_corners'),array=new Array(7);
        assert.equal(corners.length,6);assert.equal(get('GetCornersNonAlloc',array),6);
        for(let i=0;i<6;i++){
            const expected=d*[-4,-3.25,-.75,.75,3.25,4][i];
            near(corners[i].x,expected);near(corners[i].z,expected*.2);
            near(array[i].x,expected);near(array[i].z,expected*.2);
        }
        array[1].z=-55;
        near(get('get_corners')[1].z,-.65*d);
    }
});


test('Point links retain both endpoints while a grazing tile seam adds no extra turn',()=>{
    const tiles=[];
    for(const x of [-10,-6,6,10])for(const z of [-2,2])tiles.push(platform(x,z,2,2));
    const {state,nav,route}=scene(tiles);
    nav('AddLink',{startPosition:v(-4),endPosition:v(4),area:2,width:0,bidirectional:true,agentTypeID:0,costModifier:-1});
    for(const d of [1,-1]){
        const p=route(v(-9*d),v(9*d));
        assert.equal(p.status,0);
        const corners=state.call('AI.NavMeshPath','get_corners',p,[]);
        assert.equal(corners.length,4);
        for(let i=0;i<4;i++){near(corners[i].x,[-9,-4,4,9][i]*d);near(corners[i].z,0)}
    }
});

test('Runtime bake reports clipped source bounds in data space and snapshots the async inputs',()=>{
    const {state,tick,nav}=scene(undefined,[],{},doc=>{doc.navMesh.builder=true});
    const settings=nav('GetSettingsByIndex',0);
    const builder=(fn,...args)=>state.call('AI.NavMeshBuilder',fn,null,args);
    const get=asset=>state.call('AI.NavMeshData','get_sourceBounds',asset,[]);
    const id={x:0,y:0,z:0,w:1};
    const src=(x,z,shape=2)=>({shape,area:0,size:v(16,2,12),
        transform:state.call('Matrix4x4','TRS',null,[v(x,-1,z),id,v(1,1,1)])});
    const clip=(x=60,y=6,z=60)=>({center:v(),min:v(-x,-y,-z),max:v(x,y,z),size:v(2*x,2*y,2*z)});
    // The test deliberately returns no polygons. The reported bounds
    // must describe the sources, independently of the output triangles.
    state.adapter.bakeNavigation=(input,output)=>{
        new Float32Array(output).set([new Float32Array(input)[0],0,0]);return 3;
    };
    const nearby=src(3,-1),modifier=src(25,2,5);
    const asset=builder('BuildNavMeshData',settings,[nearby,modifier],clip(),v(),id);
    function expect(center,size){
        const b=get(asset);
        for(const k of ['x','y','z']){near(b.center[k],center[k]);near(b.size[k],size[k])}
    }
    expect(v(14,-1,.5),v(38,2,15));
    assert.equal(builder('UpdateNavMeshData',asset,settings,[nearby,modifier],clip(4,1.5,4)),1);
    expect(v(0,-.75,0),v(8,1.5,8));
    asset.position=v(3,0,-1);
    asset.rotation={x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2};
    const op=builder('UpdateNavMeshDataAsync',asset,settings,[nearby],clip());
    nearby.size.x=42;
    expect(v(0,-.75,0),v(8,1.5,8));
    tick();
    assert.equal(op.isDone,1);
    expect(v(0,-1,0),v(12,2,16));
    assert.equal(builder('UpdateNavMeshData',asset,settings,[],clip()),1);
    expect(v(),v());
});
