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
        run('ResetPath');
        tick(1,dt);
        near(run('get_velocity').x,0);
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
    run('set_updatePosition',1);near(actor.$node.p.x,4);near(actor.$node.p.y,.25);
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
