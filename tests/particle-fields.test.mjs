import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v,q}=polyMath(null,67),type='ParticleSystemForceField';
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b);
const invoke=(c,name,...args)=>c.$node?$scene(c).call(c.$type,name,c,args):null;
const contexts=new WeakMap();
const $scene=c=>contexts.get(c.$node);
function scene(source={},first={},second={}){
    const s=polyScene({v:1,particles:true,particleFields:true,particleApi:true,mathVersion:67,
        nodes:[
            {id:1,particles:{loop:false,auto:false,seed:13,delay:0,life:4,gravity:0,
                size:1,spin:0,speedScale:1,speed:0,duration:2,emitting:false,capacity:12,
                rate:0,world:true,distance:0,bursts:[],tint:[1,.5,0,.5],shape:{enabled:false},
                external:{enabled:true,multiplierCurve:1,influenceMask:4,influenceFilter:0,influences:[3]},
                ...source}},
            {id:2,layer:2,field:{gravity:0,endRange:5,directionX:2,...first}},
            {id:3,layer:1,field:{gravity:0,endRange:2,directionY:4,...second}},
            {id:4,light:{type:'Point',color:[.5,1,.25,1],range:5,intensity:2,enabled:false}},
            {id:5}
        ]},[]);
    for(let i=1;i<=5;i++)contexts.set(s.map[i],s);
    const system=s.map[1].fx.c;
    const force=i=>s.map[i].components[type];
    const fields=invoke(system,'get_externalForces'),lights=invoke(system,'get_lights');
    const advance=()=>invoke(system,'Simulate',.125,false,false,false);
    const spawn=(n=1)=>{invoke(system,'Emit',n);return s.map[1].fx.items[0]};
    return {s,system,fields,lights,force,advance,spawn};
}
test('live influences use the current layer, enabled state and source identity',()=>{
    const {s,system,fields,force,spawn,advance}=scene();
    const a=force(2),b=force(3),p=spawn();
    assert.equal(invoke(fields,'GetInfluence',0),b);
    assert.equal(invoke(fields,'IsAffectedBy',a),1);
    assert.equal(invoke(fields,'IsAffectedBy',b),0);
    advance();near(p.velocity.x,.25);near(p.velocity.y,0);
    invoke(fields,'set_influenceFilter',1);
    assert.equal(invoke(fields,'IsAffectedBy',b),1);
    advance();near(p.velocity.x,.25);near(p.velocity.y,.5);
    s.call('Behaviour','set_enabled',b,[false]);assert.equal(invoke(fields,'IsAffectedBy',b),0);advance();near(p.velocity.y,.5);
    s.call('Behaviour','set_enabled',b,[true]);advance();near(p.velocity.y,1);
    invoke(fields,'SetInfluence',0,a);
    invoke(fields,'set_multiplier',2);
    advance();near(p.velocity.x,.75);near(p.velocity.y,1);
    invoke(fields,'AddInfluence',b);
    assert.equal(invoke(fields,'get_influenceCount'),2);
    invoke(fields,'AddInfluence',b);
    assert.equal(invoke(fields,'get_influenceCount'),3);
    invoke(fields,'RemoveInfluence',b);
    assert.equal(invoke(fields,'get_influenceCount'),1);
    invoke(fields,'RemoveInfluence',0);
    assert.equal(invoke(fields,'get_influenceCount'),0);
    assert.equal(invoke(invoke(system,'get_externalForces'),'get_multiplier'),2);
    invoke(fields,'AddInfluence',b);
    invoke(fields,'RemoveAllInfluences');
    assert.equal(invoke(fields,'get_influenceCount'),0);
});
test('module and force settings copy value types and keep component references',()=>{
    const {s,fields,force,spawn,advance}=scene();
    const a=force(2);
    const dir=invoke(a,'get_directionX');
    dir.constantMax=6;
    assert.equal(invoke(a,'get_directionX').constantMax,2);
    invoke(a,'set_directionX',dir);
    dir.constantMax=-1;
    assert.equal(invoke(a,'get_directionX').constantMax,6);
    const p=spawn();
    advance();near(p.velocity.x,.75);
    invoke(a,'set_startRange',.5);
    advance();near(p.velocity.x,.75);
    s.call('Object','DestroyImmediate',null,[a]);
    assert.equal(s.map[2].components[type],undefined);
    assert.equal(invoke(fields,'IsAffectedBy',a),0);
    advance();near(p.velocity.x,.75);
});
test('particle lights share the existing light budget without adding GameObjects',()=>{
    const {s,lights,spawn}=scene();
    const template=s.map[4].components.Light;
    invoke(lights,'set_light',template);
    invoke(lights,'set_enabled',1);
    invoke(lights,'set_maxLights',2);
    invoke(lights,'set_ratio',1);
    invoke(lights,'set_rangeMultiplier',1.5);
    invoke(lights,'set_intensityMultiplier',4);
    const count=Object.keys(s.map).length;
    spawn(4);
    const list=()=>{const out=[];s.particles.fields.illuminate((slot,pose)=>out.push([slot.light,pose]));return out};
    const result=list();
    assert.equal(result.length,2);
    assert.equal(invoke(lights,'get_light'),template);
    for(const [lamp,pose] of result){
        near(lamp.range,7.5);near(lamp.intensity,4);
        near(lamp.color.g,.5);near(lamp.color.b,0);
        near(pose.p.x,0);
    }
    invoke(lights,'set_enabled',0);
    assert.equal(list().length,0);
    assert.equal(Object.keys(s.map).length,count);
    assert.equal(template.$node.light.range,5);
});

function sourceModels(){
    const s=polyScene({v:1,particleApi:true,particles:true,particleModels:true,mathVersion:67,
        mutableMeshes:[],types:{},nodes:[{id:1,name:'Dust',kind:'ParticleSystemRenderer',parts:[{color:[1,1,1,1]}],
            particles:{loop:true,auto:false,seed:9,delay:0,life:5,speed:0,gravity:0,
             size:1,spin:0,speedScale:1,scale:'Hierarchy',duration:1,emitting:false,capacity:10,rate:0,world:true,distance:0,
             bursts:[],tint:[1,1,1,1],shape:{enabled:false},align:'Local',mode:'Billboard',pivot:[0,0,0],
             frames:[{texture:null,uv:[0,0,1,1]}]}}]},[]);
    const n=s.map[1],f=n.fx;
    const renderer=(k,...args)=>s.call('ParticleSystemRenderer',k,n.components.ParticleSystemRenderer,args);
    const change=(m,k,value)=>s.call('Mesh','set_'+k,m,[value]);
    const mesh=(name,x)=>{
        const m=s.meshes.create(name);
        change(m,'vertices',[v(x,0,0),v(0,1,0),v(0,0,1)]);
        change(m,'normals',[v(1),v(0,1),v(0,0,1)]);
        change(m,'triangles',[0,1,2]);return m;
    };
    const draw=()=>Array.from(s.particles.faces(n,v(1),v(0,1)).values());
    s.call('ParticleSystem','Emit',f.c,[1]);
    return {s,renderer,change,mesh,draw,f};
}
test('emitter uses live mesh positions, colors and topology after reassignment and edits',()=>{
    const {s,renderer,mesh,change,draw}=sourceModels();
    renderer('set_renderMode',4);
    const first=mesh('Shard',2),second=mesh('Chunk',5);
    renderer('set_mesh',first);
    assert.equal(renderer('get_mesh'),first);
    assert.equal(draw()[0].vertices.length,36);near(draw()[0].vertices[0],2);
    change(first,'vertices',[v(4),v(0,2),v(0,0,1)]);
    change(first,'colors',[polyMath().color(0,1,0,1),polyMath().color(),polyMath().color()]);
    change(first,'triangles',[2,0,1]);
    const page=draw()[0];
    assert.deepEqual(Array.from(page.indices),[2,0,1]);
    near(page.vertices[0],4);near(page.vertices[8],0);near(page.vertices[9],1);
    renderer('set_mesh',second);
    near(draw()[0].vertices[0],5);
    s.meshes.destroy(second);assert.equal(draw().length,0);
    renderer('set_mesh',null);
    assert.equal(draw().length,0);
});
test('mesh arrays copy the requested prefix and keep source identities and distribution separate',()=>{
    const {renderer,mesh,draw,f}=sourceModels();
    const a=mesh('First',2),b=mesh('Second',5);
    const sources=[a,b,b];
    renderer('SetMeshes',sources,2);sources[0]=b;
    renderer('set_meshDistribution',1);
    renderer('SetMeshWeightings',[1,3,3],2);
    const got=[null,null,null],weights=[0,0,5];
    assert.equal(renderer('get_meshCount'),2);
    assert.equal(renderer('GetMeshes',got),2);
    assert.equal(got[0],a);assert.equal(got[1],b);assert.equal(got[2],null);
    assert.equal(renderer('GetMeshWeightings',weights),3);
    assert.deepEqual(weights,[1,3,0]);
    renderer('set_renderMode',4);
    f.items[0].u=.45;
    near(draw()[0].vertices[0],5);
    renderer('set_meshDistribution',0);
    near(draw()[0].vertices[0],2);
    renderer('SetMeshWeightings',[0,1]);
    near(draw()[0].vertices[0],2);
    renderer('set_meshDistribution',1);
    near(draw()[0].vertices[0],5);
    assert.throws(()=>renderer('SetMeshes',[b],2));
    assert.equal(renderer('get_meshCount'),2);
    renderer('SetMeshes',[]);
    assert.equal(renderer('get_mesh'),null);
    assert.equal(draw().length,0);
});

test('playback checkpoint restores loop phase, sub-frame debt and random state without overwriting live particles',()=>{
    const {s,system}=scene({emitting:true,rate:9,delay:.125,duration:.5,loop:true,capacity:32,speed:[1,2],life:[5,6]});
    const f=system.$node.fx;
    const simulate=(t,restart=false)=>invoke(system,'Simulate',t,0,+restart,0);
    simulate(.8125,true);
    near(invoke(system,'get_time'),.1875);
    near(invoke(system,'get_totalTime'),.8125);
    const snapshot=invoke(system,'GetPlaybackState'),pos=snapshot.last.x;
    assert.equal(snapshot.$struct,true);
    assert.equal(f.items.length,6);
    const past=f.items.map(p=>({...p}));
    const summary=()=>f.items.map(p=>[p.life,p.age,p.velocity.z,p.p.z,p.k]);
    simulate(.5);
    const next=summary();
    s.map[1].p.x+=5;
    simulate(.5);
    invoke(system,'SetPlaybackState',snapshot);
    near(invoke(system,'get_totalTime'),.8125);
    assert(f.items.length>next.length);
    s.map[1].p.x=pos;
    s.particles.replace(f,past);
    simulate(.5);
    assert.deepEqual(summary(),next);
    assert.equal(snapshot.last.x,pos);
    invoke(system,'SetPlaybackState',snapshot);
    assert.equal(invoke(system,'GetPlaybackState').fraction,snapshot.fraction);
});
test('independent particle axes follow the emitting and lifetime modules',()=>{
    const {system}=scene();
    assert.equal(invoke(system,'get_has3DParticleRotations'),0);
    assert.equal(invoke(system,'get_hasNonUniformParticleSizes'),0);
    const main=invoke(system,'get_main');
    invoke(main,'set_startRotation3D',1);
    invoke(main,'set_startSize3D',1);
    assert.equal(invoke(system,'get_has3DParticleRotations'),0);
    assert.equal(invoke(system,'get_hasNonUniformParticleSizes'),0);
    invoke(system,'Simulate',0,false,true,false);
    assert.equal(invoke(system,'get_has3DParticleRotations'),1);
    assert.equal(invoke(system,'get_hasNonUniformParticleSizes'),1);
    invoke(main,'set_startRotation3D',0);
    invoke(main,'set_startSize3D',0);
    invoke(system,'Simulate',0,false,true,false);
    assert.equal(invoke(system,'get_hasNonUniformParticleSizes'),0);
    const size=invoke(system,'get_sizeOverLifetime'),spin=invoke(system,'get_rotationOverLifetime');
    for(const module of [size,spin]){
        invoke(module,'set_enabled',1);invoke(module,'set_separateAxes',1);
    }
    invoke(system,'Simulate',0,false,true,false);
    assert.equal(invoke(system,'get_has3DParticleRotations'),1);
    assert.equal(invoke(system,'get_hasNonUniformParticleSizes'),1);
});

test('independent emitter and simulation transform keep existing particles attached to the selected frame',()=>{
    const {s,system}=scene({world:false,speed:4,external:{enabled:false},frames:[{texture:null,uv:[0,0,1,1]}]});
    const main=invoke(system,'get_main');
    const n=s.map[1],pole=s.map[5],f=n.fx;
    s.call('Transform','set_position',n.components.Transform,[v(3,1,5)]);
    s.call('Transform','set_position',pole.components.Transform,[v(2,0,-1)]);
    s.call('Transform','set_rotation',pole.components.Transform,[polyMath().euler(0,90,0)]);
    invoke(main,'set_customSimulationSpace',pole.components.Transform);
    invoke(main,'set_simulationSpace',2);
    assert.equal(invoke(main,'get_simulationSpace'),2);
    assert.equal(invoke(main,'get_customSimulationSpace'),pole.components.Transform);
    invoke(system,'Emit',1);
    const it=f.items[0];
    near(it.p.x,-6);near(it.p.y,1);near(it.p.z,1);
    near(it.velocity.x,-4);near(it.velocity.z,0);
    s.call('Transform','set_position',pole.components.Transform,[v(5,4,-1)]);
    s.call('Transform','set_position',n.components.Transform,[v(0,3,2)]);
    invoke(system,'Simulate',.05,false,false,false);
    const point=s.particles.point(f,it.p),local=s.particles.toOwner(f,it.p,s.world(n));
    near(point.x,6);near(point.y,5);near(point.z,5.2);
    near(local.x,6);near(local.y,2);near(local.z,3.2);
    invoke(system,'Emit',1);
    const newer=s.particles.point(f,f.items[1].p);
    near(newer.x,0);near(newer.y,3);near(newer.z,2);
    invoke(main,'set_simulationSpace',1);assert.equal(invoke(main,'get_simulationSpace'),1);
    invoke(main,'set_customSimulationSpace',null);
    assert.equal(invoke(main,'get_customSimulationSpace'),null);
});

function collisionLab(two,force=0,extra={}){
    const floor={d2:two,kind:two?'BoxCollider2D':'BoxCollider',size:[8,1,1],center:[0,-.5,0]};
    const contacts={enabled:true,world:true,mode:+two,bounce:1,dampen:0,lifetimeLoss:0,
        radiusScale:1,mask:4,dynamic:true,messages:true,colliderForce:force,
        minKillSpeed:0,maxKillSpeed:100,...extra};
    const s=polyScene({v:1,particles:true,queries2D:true,particleApi:true,particleContacts:true,
        sweeps:true,mathVersion:67,world2D:{},nodes:[
            {id:1,particles:{auto:false,duration:1,loop:true,delay:0,gravity:0,capacity:20,seed:41,
                speed:0,speedScale:1,spin:0,emitting:false,life:8,size:.2,tint:[1,1,1,1],world:true,
                shape:{enabled:false},scale:'Hierarchy',contacts}},
            {id:2,layer:2,shapes:[{...floor,trigger:true}],p:[0,.2,0]},
            {id:3,layer:1,shapes:[floor],p:[0,.3,0]},
            {id:4,layer:2,shapes:[floor],p:[0,0,0],...(force?{body:{d2:two,mass:2,inertia:two?1:[1,1,1]}}:{})}
        ]},[]);
    const n=s.map[1],f=n.fx,mod=s.call('ParticleSystem','get_collision',f.c,[]);
    const hits=[];
    s.hook=(n,key,args)=>{if(key==='OnParticleCollision')hits.push([n.id,args[0].$node.id])};
    const call=(name,...args)=>s.call('ParticleSystem',name,f.c,args);
    const config=(name,...args)=>s.call(mod.$type,name,mod,args);
    function shoot(z=0){
        call('Emit',{$type:'ParticleSystem+EmitParams',position:v(.3,.45,z),velocity:v(0,-5,2),
            startLifetime:2,randomSeed:19,startSize3D:v(.2,.2,.2)},1);
        call('Simulate',.1,false,false,false);
        return f.items.at(-1);
    }
    return {s,f,config,shoot,hits};
}
test('a planar particle sweep handles oblique depth travel, trigger filtering and event identity',()=>{
    const {s,f,shoot,hits,config}=collisionLab(true);
    const p=shoot(4);
    near(p.p.z,4.2);near(p.velocity.z,2);
    assert(p.p.y>.1&&p.p.y<.4,p.p.y);
    near(p.velocity.y,5);
    assert.deepEqual(hits,[[1,4],[4,1]]);
    const event=f.events.get(s.map[4])[0];
    assert.equal(event.colliderComponent.$node,s.map[4]);
    near(event.velocity.y,-5);near(event.normal.y,1);
    config('set_mode',0);
    assert.equal(config('get_mode'),0);
    near(shoot(4).velocity.y,-5);
    near(shoot(0).velocity.y,-5);
    near(collisionLab(false).shoot(0).velocity.y,5);
});
test('particle collider force affects only a permitted dynamic target in its own physics world',()=>{
    for(const two of [true,false]){
        const {s,shoot,config}=collisionLab(two,2);
        config('set_enableDynamicColliders',false);
        near(shoot().velocity.y,-5);
        near(s.map[4].body.velocity.y,0);
        s.call('ParticleSystem','Clear',s.map[1].fx.c,[false]);
        config('set_enableDynamicColliders',true);
        for(const k of ['CollisionAngle','ParticleSize','ParticleSpeed'])
            config('set_multiplyColliderForceBy'+k,false);
        near(shoot().velocity.y,5);
        near(s.map[4].body.velocity.y,-1);
    }
});

test('field sampling includes tiny offsets, the strict cylinder cap and float substep boundaries',()=>{
    const {s,system,force}=scene({},{directionX:2,length:2,gravity:1,endRange:4});
    s.time.maximumParticleDeltaTime=.03;
    function shoot(p,t){
        invoke(system,'Simulate',0,false,true,false);
        invoke(system,'Emit',1);
        const particle=system.$node.fx.items[0];
        particle.p=p;
        invoke(system,'Simulate',t,false,false,false);
        return particle;
    }
    near(shoot(v(),.15).velocity.x,-.45);
    near(shoot(v(.000001),.15).velocity.x,-1.2);
    near(shoot(v(.0001),.025).velocity.x,-.7);
    invoke(force(2),'set_shape',2);
    near(shoot(v(1,1),.01).velocity.x,0);
    near(shoot(v(1,-1),.01).velocity.x,0);
    near(shoot(v(1,-.999),.01).velocity.x,-.28);
});

test('renderer slots retain null holes while GetMeshes compacts live sources',()=>{
    const {renderer,mesh}=sourceModels(),a=mesh(1),b=mesh(4),out=[null,null,null,null,null];
    const weights=[0,0,0,0,5];
    assert.equal(renderer('GetMeshWeightings',weights),4);
    assert.deepEqual(weights,[1,1,1,1,5]);
    renderer('SetMeshes',[a,a,b,a,b]);
    assert.equal(renderer('get_meshCount'),4);
    renderer('set_mesh',null);
    assert.equal(renderer('get_mesh'),null);
    assert.equal(renderer('get_meshCount'),3);
    assert.equal(renderer('GetMeshes',out),3);
    assert.equal(out[0],a);assert.equal(out[1],b);assert.equal(out[2],a);
    renderer('SetMeshWeightings',[-.125,0,18,4]);
    renderer('SetMeshes',[]);
    assert.equal(renderer('get_meshCount'),0);
    assert.equal(renderer('GetMeshWeightings',weights),4);
    assert.deepEqual(weights,[-.125,0,18,4,5]);
});

test('shell thickness contracts three independent coordinates toward the low corner',()=>{
    for(const type of ['BoxShell','BoxEdge']){
        for(const b of [0,.25,.625,1]){
            const {system}=scene({capacity:1024,world:false,shape:{enabled:true,type,
                boxThickness:[b,b,b],scale:[2,2,2],rotation:[0,0,0,1],offset:[0,0,0]}});
            invoke(system,'Emit',1024);
            const points=system.$node.fx.items.map(p=>[p.p.x,p.p.y,p.p.z]);
            assert.equal(points.length,1024);
            const avg=xs=>xs.reduce((a,x)=>a+x,0)/xs.length;
            const extent=avg(points.map(r=>Math.max(...r.map(Math.abs))));
            const expected=type==='BoxShell'?[1,.9005,.8537,.9086]:[1,.9625,.9262,.9482];
            assert(Math.abs(extent-expected[[0,.25,.625,1].indexOf(b)])<.035);
            assert(Math.abs(avg(points.flat())+b*.5)<.04);
        }
    }
});

test('world contacts report the swept particle center and reflect the remaining displacement',()=>{
    // Unity 6000.7.1f1, high quality, 25 cm particles. Independent event
    // and position samples. Off-axis hits separate radius from path inset.
    for(const [two,gap,x,y,px,py,vx,vy] of [
        [false,.035,.12908125,.121225,.144540625,.1418375,1.5,2],
        [true,.035,.13,.122,.145,.143,1.5,2],
        [false,.1,null,null,.16,.145,3,-4],
        [true,.1,null,null,.16,.145,3,-4]
    ]){
        const {s,f}=collisionLab(two,0,{dampen:.5});
        const call=(name,...args)=>s.call('ParticleSystem',name,f.c,args);
        call('Simulate',0,false,true,false);
        call('Emit',{$type:'ParticleSystem+EmitParams',position:v(.1,.125+gap,0),velocity:v(3,-4,0),
            startLifetime:6,randomSeed:7,startSize3D:v(.25,.25,.25)},1);
        call('Simulate',.02,false,false,false);
        const e=f.events?.get(s.map[4])?.[0];
        assert.equal(!!e,x!=null);
        if(e){
            near(e.intersection.x,x);near(e.intersection.y,y);
            near(e.velocity.x,3);near(e.velocity.y,-4);near(e.normal.y,1);
        }
        const particle=f.items[0];
        near(particle.p.x,px);near(particle.p.y,py);
        near(particle.velocity.x,vx);near(particle.velocity.y,vy);
    }
});
test('particles starting inside a surface report penetration and keep their remaining travel',()=>{
    for(const [two,y,normal,center] of [[false,.307,-1,.125],[true,.2418,1,.0924]]){
        const {s,f}=collisionLab(two);
        const call=(name,...args)=>s.call('ParticleSystem',name,f.c,args);
        call('Simulate',0,false,true,false);
        call('Emit',{$type:'ParticleSystem+EmitParams',position:v(.1,.083,0),velocity:v(0,-7,0),
            startLifetime:6,randomSeed:7,startSize3D:v(.25,.25,.25)},1);
        call('Simulate',.02,false,false,false);
        const event=f.events.get(s.map[4])[0];
        near(event.intersection.y,center);near(event.normal.y,normal);
        near(f.items[0].p.y,y);near(f.items[0].velocity.y,7);
    }
});

function cachedSnow({quality=1,budget=2,voxelSize=.5,two=false}={}){
    const {s,f,config}=collisionLab(two,0,{quality,voxelSize,dynamic:false});
    s.doc.particleRaycastBudget=budget;
    s.time.deltaTime=1/30;s.time.maximumParticleDeltaTime=.03;
    const call=(name,...args)=>s.call('ParticleSystem',name,f.c,args);
    call('Stop',false,0);call('Play',false);
    const step=(xs,manual=false,y=.18)=>{
        const list=xs.map((x,i)=>({$type:'ParticleSystem+Particle',position:v(x,y,.1),
            velocity:v(0,-6,0),remainingLifetime:3,startLifetime:3,
            startSize3D:v(.1,.1,.1),startColor:polyMath().color(255,255,255,255),randomSeed:i+1}));
        call('SetParticles',list,list.length,0);
        ++s.time.frameCount;
        if(manual)call('Simulate',1/30,false,false,false);
        else s.particles.tick();
        return Array.from(f.items,p=>p.velocity.y);
    };
    return {s,f,step,config,call};
}
test('World collision queries share a frame budget across substeps and reuse planes across particle slots',()=>{
    const snow=cachedSnow();
    const points=[.1,.6,1.1,1.6,2.1,2.6];
    assert.deepEqual(snow.step(points),[6,6,6,6,-6,-6]);
    assert.deepEqual(snow.step(points),[6,6,6,6,6,6]);
    snow.s.doc.particleRaycastBudget=0;
    assert.deepEqual(snow.step([2.62,1.18,.15,-1]),[6,6,6,-6]);
    snow.config('set_voxelSize',.1);
    assert.deepEqual(snow.step([.1,.15]),[-6,-6]);
});
test('One voxel serves nearby particles and explicit simulation does not mint a new query budget',()=>{
    const close=[.30,.31,.32,.33,.34];
    const snow=cachedSnow({budget:1});
    assert.deepEqual(snow.step(close),[6,6,6,6,6]);
    for(const p of snow.f.items)near(p.p.y,.12);
    const manual=cachedSnow();
    assert.deepEqual(manual.step(close,true),[-6,-6,-6,-6,-6]);
    const full=cachedSnow({quality:0,budget:0});
    assert.deepEqual(full.step(close),[6,6,6,6,6]);
});
test('Low quality searches on the fifth tick, keeps warm planes and rotates through the live slots',()=>{
    const snow=cachedSnow({quality:2,budget:1});
    const xs=Array.from({length:12},(_,i)=>i*.5-2.8);
    const results=[];
    for(let i=0;i<15;i++)results.push(snow.step(xs).filter(v=>v>0).length);
    assert.deepEqual(results,[0,0,0,0,4,4,4,4,4,8,8,8,8,8,12]);
    snow.s.doc.particleRaycastBudget=0;
    assert.deepEqual(snow.step(xs,true),xs.map(()=>6));
});
test('A missed packet leaves the next four particle slots their own turn',()=>{
    const snow=cachedSnow({budget:4});
    const xs=Array.from({length:12},(_,i)=>i*.5-2.8);
    assert.deepEqual(snow.step(xs,false,2.25),xs.map(()=>-6));
    assert.deepEqual(snow.step(xs),[-6,-6,-6,-6,6,6,6,6,-6,-6,-6,-6]);
    assert.deepEqual(snow.step(xs),[-6,-6,-6,-6,6,6,6,6,6,6,6,6]);
});

test('Static voxel planes survive a moved, disabled or replaced body until the grid changes',()=>{
    for(const change of ['move','resize','disable','replace']){
        const {step,s,config}=cachedSnow();
        assert.deepEqual(step([.1]),[6]);
        s.doc.particleRaycastBudget=0;
        const n=s.map[4],floor=n.shapes[0];
        if(change==='move'){
            s.call('Transform','set_position',n.components.Transform,[v(0,-2,0)]);
            s.call('Physics','SyncTransforms',null,[]);
        }
        if(change==='resize')floor.center.y=-2;
        if(change==='disable')floor.enabled=false;
        if(change==='replace')n.shapes[0]={...floor,component:{...floor.component}};
        assert.deepEqual(step([.1]),[6],change);
        config('set_voxelSize',.125);
        assert.deepEqual(step([.1]),[-6],change);
    }
});
test('The voxel search runs once per live slot, including on a frame split into two substeps',()=>{
    for(const [height,bounce]of [[1.98,6],[2.005,-6]]){
        const {step,s,call}=cachedSnow({budget:128});
        assert.deepEqual(step([.1],false,height),[-6]);
        s.doc.particleRaycastBudget=0;
        call('Clear',false);
        assert.deepEqual(step([.1]).map(Math.fround),[bounce]);
    }
});

function impactCapture(data){
    const out=[];
    const {s,f,config}=collisionLab(false,0,{quality:0,dynamic:false});
    const floor=s.map[4].shapes[0];
    floor.center=v(32,-.5,64);floor.size=v(70,1,134);
    s.call('Physics','SyncTransforms',null,[]);
    const call=(name,...args)=>s.call('ParticleSystem',name,f.c,args);
    for(const [y,vx,vy,restitution,dampen,interior]of data){
        call('Stop',false,0);call('Play',false);
        config('set_enableInteriorCollisions',interior);
        config('set_bounce',restitution);config('set_dampen',dampen);
        const point={$type:'ParticleSystem+Particle',position:v(.3,y,.3),velocity:v(vx,vy,0),
            remainingLifetime:3,startLifetime:3,startSize3D:v(.1,.1,.1),
            startColor:polyMath().color(255,255,255,255),randomSeed:1};
        call('SetParticles',[point],1,0);
        call('Simulate',.02,false,false,false);
        const {p,velocity}=f.items[0];
        out.push([p.x-.3,p.y,velocity.x,velocity.y]);
    }
    return out;
}
test('3D particle contacts resolve the nearest surface before reflecting the remaining travel',()=>{
    // Unity 6000.7.1f1, 0.1 m particles and an axis-aligned floor from -1 to 0.
    // Positions below include shallow sweeps and deep starts on both sides.
    const probes=[
        [.16,5,-10,1,0,.1,.138406,5,10],
        [.044,5,-10,.25,.2,.07948,.090243,4,2],
        [.044,5,10,1,0,.1,.244,5,10],
        [.04,5,10,1,0,.1,-.14,5,-10],
        [.025,5,0,1,0,.1,.075,5,0],
        [-.04,5,-10,1,0,.1,.34,5,10],
        [-.23,5,-10,.25,.2,.08,.146,4,2],
        [-.7,5,-10,1,0,.1,-1.2,5,10],
        [-1.035,5,10,1,0,.1,-1.265,5,-10]
    ];
    for(const enabled of [0,1]){
        const rows=impactCapture(probes.map(p=>[...p.slice(0,5),enabled]));
        for(const [j,row] of rows.entries())for(const [k,v] of row.entries())near(v,probes[j][k+5]);
    }
});
