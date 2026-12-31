import {polyScene,polyMath} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

function smoke(options={}){
    const scene=polyScene({v:1,dt:.02,curves:true,particles:true,particleApi:true,...options,nodes:[
        {id:1,name:'Puffs',kind:'ParticleSystemRenderer',particles:{
            duration:2,loop:true,auto:false,prewarm:false,delay:0,life:1,speed:0,size:1,spin:0,flip:0,
            tint:[1,1,1,1],gravity:0,speedScale:1,world:true,scale:'Local',unscaled:false,capacity:4,stop:'None',
            seed:1,emitting:false,rate:0,distance:0,bursts:[],frames:[{texture:null,uv:[0,0,1,1]}],
            align:'View',mode:'Billboard',pivot:[0,0,0]}}]},[]);
    const ps=scene.map[1].fx.c;
    const call=(method,...args)=>scene.call('ParticleSystem',method,ps,args);
    const flags=()=>['particleCount','isPlaying','isPaused','isStopped','isEmitting'].map(k=>call('get_'+k)).concat(call('IsAlive',false));
    const {v}=polyMath();
    const make=seed=>Object.assign(scene.zero('ParticleSystem+Particle'),{position:v(0,12,4),
        velocity:v(2,0,0),startLifetime:2,remainingLifetime:1,startSize3D:v(1,1,1),randomSeed:seed});
    return {scene,call,flags,make};
}

test('SetParticles can populate a stopped system without starting the clock',()=>{
    const {scene,call,flags,make}=smoke();
    assert.deepEqual(flags(),[0,0,0,1,0,0]);
    for(let i=0;i<8;i++){
        const p=make(100+i);
        call('SetParticles',[p],1);
        p.position.x=5;
        scene.tick(1/60);
        const b=[null,null,null,null];
        assert.deepEqual(flags(),[1,0,0,1,0,1]);
        assert.equal(call('GetParticles',b,4),1);
        assert.equal(b[0].randomSeed,i+100);
        assert.equal(b[0].remainingLifetime,1);
        assert.equal(b[0].position.x,0);
    }
    call('SetParticles',[],0);
    assert.deepEqual(flags(),[0,0,0,1,0,0]);
});

test('Replacing particle data preserves an already running or paused simulation',()=>{
    const {scene,call,flags,make}=smoke();
    call('Play',false);
    call('SetParticles',[make(27),make(28)],2);
    scene.tick(1/60);
    const rows=[null,null];
    assert.equal(call('GetParticles',rows),2);
    assert.deepEqual(flags(),[2,1,0,0,0,1]);
    assert(rows[0].remainingLifetime<1);
    call('Pause',false);
    call('SetParticles',[make(29)],1,1);
    scene.tick(1/60);
    assert.equal(call('GetParticles',rows),2);
    assert.deepEqual(flags(),[2,0,1,0,0,1]);
    assert.equal(rows[1].remainingLifetime,1);
    assert.equal(rows[1].randomSeed,29);
    call('Stop',false,0);
    assert.deepEqual(flags(),[0,0,0,1,0,0]);
});

test('Direct emitter properties preserve the underlying module, curve mode and component values',()=>{
    const {scene,call}=smoke(),{v,color}=polyMath();
    const mod=(k,method,...args)=>{
        const x=call('get_'+k);
        return scene.call(x.$type,method,x,args);
    };
    const pair=(min,max)=>scene.call('ParticleSystem+MinMaxCurve','.ctor',null,[min,max]);
    mod('main','set_startLifetime',pair(1,3));
    mod('emission','set_rateOverTime',pair(10,25));
    call('set_startLifetime',4);
    call('set_emissionRate',30);
    assert.equal(pair(1,4).curveMultiplier,0);
    assert.deepEqual(mod('main','get_startLifetime'),Object.assign(pair(1,4),{curveMultiplier:1}));
    assert.equal(mod('emission','get_rateOverTime').mode,0);
    assert.equal(mod('emission','get_rateMultiplier'),30);
    mod('emission','set_rate',pair(2,8));
    mod('emission','set_rateMultiplier',17);
    assert.deepEqual(mod('emission','get_rateOverTime'),Object.assign(pair(2,17),{curveMultiplier:1}));
    assert.equal(call('get_emissionRate'),17);
    for(const [key,field,value]of [
        ['loop','loop',0],['playOnAwake','playOnAwake',1],['maxParticles','maxParticles',7],['playbackSpeed','simulationSpeed',.25],
        ['simulationSpace','simulationSpace',0],['scalingMode','scalingMode',2],['startDelay','startDelayMultiplier',.7],
        ['startSpeed','startSpeedMultiplier',2],['gravityModifier','gravityModifierMultiplier',.5],['startSize','startSizeMultiplier',4]
    ]){
        call('set_'+key,value);assert.equal(mod('main','get_'+field),value,key);
        mod('main','set_'+field,value+0);assert.equal(call('get_'+key),value,key);
    }
    call('set_enableEmission',1);
    assert.equal(mod('emission','get_enabled'),1);
    assert.equal(call('get_duration'),mod('main','get_duration'));
    mod('main','set_randomizeRotationDirection',.4);
    assert.equal(mod('main','get_flipRotation'),.4);
    call('set_startRotation3D',v(.3,.6,.9));assert.equal(mod('main','get_startRotation3D'),0);
    assert.equal(call('get_startRotation'),.9);
    mod('main','set_startRotationZMultiplier',.7);assert.deepEqual(call('get_startRotation3D'),v(.3,.6,.7));
    call('set_startRotation',.2);assert.equal(mod('main','get_startRotationZMultiplier'),.2);
    const green=color(0,1,0,1);
    mod('main','set_startColor',scene.call('ParticleSystem+MinMaxGradient','.ctor',null,[color(1,0,0,1),green]));
    const out=call('get_startColor');
    assert.deepEqual(out,green);out.g=.1;assert.deepEqual(call('get_startColor'),green);
    call('set_startColor',color(1,1,0,1));
    assert.equal(mod('main','get_startColor').mode,0);
    assert.deepEqual(mod('main','get_startColor').colorMax,color(1,1,0,1));
});

test('Shape, row, flip and collision aliases share modern state',()=>{
    const {scene,call}=smoke(),{v}=polyMath();
    const use=(k,method,...args)=>{
        const x=call('get_'+k);
        return scene.call(x.$type,method,x,args);
    };
    const shape=(...a)=>use('shape',...a),sheet=(...a)=>use('textureSheetAnimation',...a);
    shape('set_box',v(1,2,3));assert.deepEqual(shape('get_scale'),v(1,2,3));
    for(const t of [.4,.5,.6]){
        shape('set_randomDirectionAmount',t);
        assert.equal(shape('get_randomDirection'),+(t>=.5));
    }
    shape('set_randomDirection',0);assert.equal(shape('get_randomDirectionAmount'),0);
    sheet('set_rowMode',2);assert.equal(sheet('get_useRandomRow'),0);
    sheet('set_useRandomRow',1);assert.equal(sheet('get_rowMode'),1);
    for(const k of ['U','V'])sheet('set_flip'+k,k==='U'?.1:.2);
    const renderer=scene.map[1].components.ParticleSystemRenderer;
    assert.deepEqual(scene.call('ParticleSystemRenderer','get_flip',renderer,[]),v(.1,.2,0));
    scene.call('ParticleSystemRenderer','set_flip',renderer,[v(.3,.6,.9)]);
    assert.equal(sheet('get_flipU'),.3);assert.equal(sheet('get_flipV'),.6);
    use('collision','AddPlane',scene.map[1].components.Transform);
    assert.equal(use('collision','get_maxPlaneCount'),use('collision','get_planeCount'));
});

test('Both direct Emit overloads copy each particle and keep seed bits across the randomValue alias',()=>{
    const {scene,call,make}=smoke(),{v,color}=polyMath();
    const ps=make(5);
    const field=(k,...args)=>scene.call(ps.$type,k,ps,args);
    field('set_randomValue',-2.25);
    assert.equal(ps.randomSeed>>>0,0xc0100000);assert.equal(field('get_randomValue'),-2.25);
    ps.randomSeed=0x80000000;assert(Object.is(field('get_randomValue'),-0));
    ps.randomSeed=0xc0100000;
    field('set_size',.75);assert.deepEqual(ps.startSize3D,v(.75,.75,.75));
    field('set_lifetime',1.25);assert.equal(field('get_remainingLifetime'),1.25);
    field('set_color',color(8,16,24,32));assert.deepEqual(field('get_startColor'),field('get_color'));
    ps.startSize3D=v(.5,1,1.25);ps.rotation3D=v(30,40,45);ps.angularVelocity3D=v(60,0,120);
    const first=color(255,32,144,60);
    call('Emit',v(1,2,3),v(1,3,7),.7,3,first);
    assert.equal(call('get_has3DParticleRotations'),1);
    call('Emit',{...ps,startLifetime:0});
    call('Emit',{...ps,remainingLifetime:0});
    call('Emit',{...ps,remainingLifetime:-.5});
    call('Emit',ps);
    ps.position.z=12;ps.startColor.g=64;
    const out=new Array(4);
    assert.equal(call('GetParticles',out,out.length),2);
    assert.equal(out[0].randomSeed,5);assert.equal(out[0].startLifetime,3);assert.equal(out[0].remainingLifetime,3);
    assert.deepEqual(out[0].startColor,first);assert.deepEqual(out[0].position,v(1,2,3));
    assert.deepEqual(out[0].velocity,v(1,3,7));assert.deepEqual(out[0].startSize3D,v(.7,.7,.7));
    assert.equal(out[1].randomSeed>>>0,0xc0100000);assert.equal(out[1].startColor.g,16);assert.equal(out[1].position.z,4);
    assert.equal(out[1].startLifetime,2);assert.equal(out[1].remainingLifetime,1.25);
    assert.deepEqual(out[1].startSize3D,ps.startSize3D);
    for(const key of ['rotation3D','angularVelocity3D'])for(const axis of ['x','y','z'])
        assert(Math.abs(out[1][key][axis]-ps[key][axis])<1e-4);
});

test('Native ranges normalize constant multipliers while managed structs keep the authored value',()=>{
    const {scene,call}=smoke({particleFields:true});
    const mod=(k,method,...args)=>{
        const x=call('get_'+k);
        return scene.call(x.$type,method,x,args);
    };
    const pair=scene.call('ParticleSystem+MinMaxCurve','.ctor',null,[3,5]);
    pair.curveMultiplier=9;
    const burst=scene.call('ParticleSystem+Burst','.ctor',null,[1,pair]);
    assert.equal(burst.count.curveMultiplier,9);
    mod('emission','SetBursts',[burst],1);
    assert.deepEqual({...mod('emission','GetBurst',0).count},{...pair,curveMultiplier:1});
    for(const [module,key] of [['externalForces','multiplierCurve'],['lights','intensity'],['collision','dampen']]){
        mod(module,'set_'+key,pair);
        const extras=key==='dampen'?{constantMin:1,constantMax:1}:{};
        assert.deepEqual({...mod(module,'get_'+key)},{...pair,...extras,curveMultiplier:1});
    }
    assert.equal(pair.curveMultiplier,9);
});
test('Emission applies nonuniform shape scale before rotation and preserves signed angle fields',()=>{
    const {scene,call}=smoke(),{v}=polyMath();
    const m=call('get_shape'),shape=(k,...args)=>scene.call(m.$type,k,m,args);
    shape('set_enabled',1);shape('set_shapeType',4);
    shape('set_rotation',v(10,-20,38));
    assert.deepEqual(shape('get_rotation'),v(10,-20,38));
    shape('set_rotation',v(0,90,0));shape('set_scale',v(2,1,3));
    shape('set_angle',30);shape('set_radius',1);shape('set_radiusThickness',0);
    shape('set_arcMode',3);shape('set_arc',360);
    call('set_startSpeed',2);
    call('Emit',4);
    const items=new Array(4);
    assert.equal(call('GetParticles',items,4),4);
    const near=(a,b)=>assert(Math.abs(a-b)<.00001,a+' '+b);
    near(items[0].position.z,-2);
    near(items[0].velocity.x,1.86651305);near(items[0].velocity.z,-.71842121);
    for(const {velocity:d} of items)near(Math.hypot(d.x,d.y,d.z),2);
});

test('particle uploads respect separate vertex and index budgets and leave copied meshes intact',()=>{
    const {scene,call,make}=smoke(),node=scene.map[1];
    const budget=(a,b)=>scene.call('ParticleSystem','SetMaximumPreMappedBufferCounts',null,[a,b]);
    const reset=()=>scene.call('ParticleSystem','ResetPreMappedBufferMemory',null,[]);
    node.parts=[{color:polyMath().color()}];
    const one=make(31),two=make(32);
    one.startColor=two.startColor=polyMath().color(250,128,64,255);
    call('SetParticles',[one,two],2);
    function upload(during){
        let page;
        scene.particles.submit(node,undefined,undefined,pages=>{
            page=pages.get(null);
            assert(page);
            during?.(page);
        });
        return page;
    }
    const snapshot=scene.particles.geometry(node).get(null);
    const copy=Array.from(snapshot.vertices);
    budget(1,0);
    const a=upload(),b=upload();
    assert.equal(a.vertices,b.vertices);
    assert.notEqual(a.indices,b.indices);
    assert.notEqual(snapshot.vertices,b.vertices);
    assert.notEqual(snapshot.indices,b.indices);
    assert.deepEqual(Array.from(b.vertices),copy);
    assert.equal(b.indices.length,12);
    budget(0,1);
    call('SetParticles',[one],1);
    const c=upload(),d=upload();
    assert.notEqual(c.vertices,d.vertices);
    assert.equal(c.indices,d.indices);
    assert.equal(d.vertices.length,48);
    assert.equal(d.indices.length,6);
    assert.deepEqual(Array.from(snapshot.vertices),copy);
    budget(1,1);
    const e=upload();
    reset();
    const f=upload(reset);
    const g=upload();
    assert.notEqual(f.vertices,e.vertices);
    assert.notEqual(f.indices,e.indices);
    assert.notEqual(g.vertices,f.vertices);
    assert.notEqual(g.indices,f.indices);
    let thrown;
    assert.throws(()=>upload(page=>{thrown=page;throw Error('interrupted upload')}),/interrupted upload/);
    const again=upload();
    assert.equal(thrown.vertices,again.vertices);
    assert.equal(again.vertices.length,48);
    assert.equal(again.indices.length,6);
});

test('Procedural eligibility follows configuration at Play and invalidates on a live script edit',()=>{
    for(const [name,can] of Object.entries({shape:1,emission:1,velocityOverLifetime:1,
        limitVelocityOverLifetime:0,inheritVelocity:1,lifetimeByEmitterSpeed:1,
        forceOverLifetime:1,colorOverLifetime:1,colorBySpeed:1,sizeOverLifetime:1,
        sizeBySpeed:1,rotationOverLifetime:1,rotationBySpeed:0,noise:0,collision:0,subEmitters:0,
        trigger:0,lights:1,externalForces:0,
        textureSheetAnimation:1,trails:0,customData:1})){
        const {call,scene}=smoke({turbulence:true,particleLinks:true,
            particleTriggers:true,particleFields:true,particleTrails:true});
        const eligible=()=>call('get_proceduralSimulationSupported');
        const mod=call('get_'+name),main=call('get_main');
        const set=(handle,k,x)=>scene.call(handle.$type,'set_'+k,handle,[x]);
        set(main,'simulationSpace',0);
        set(mod,'enabled',1);
        assert.equal(eligible(),1,name+' while stopped');
        call('Play',false);
        assert.equal(eligible(),can,name+' while playing');
        assert.equal(call('get_automaticCullingEnabled'),can,name+' legacy alias');
        set(main,'startLifetimeMultiplier',3.03);
        assert.equal(eligible(),0,name+' after edit');
        call('Stop',false,0);
        assert.equal(eligible(),0,name+' ended');
    }
});

test('World contact settings retain independent quality and voxel size on a dormant module',()=>{
    const {call,scene}=smoke();
    const c=call('get_collision');
    const mod=(op,...args)=>scene.call(c.$type,op,c,args);
    assert.deepEqual(['enabled','quality','voxelSize','enableInteriorCollisions'].map(k=>mod('get_'+k)),[0,0,.5,0]);
    for(const [k,v,want] of [['voxelSize',.02,.02],['quality',2,2],['maxCollisionShapes',-1,0],
        ['voxelSize',0,.0001],['radiusScale',-1,.0001],['enableInteriorCollisions',1,1]]){
        mod('set_'+k,v);
        assert(Math.abs(mod('get_'+k)-want)<1e-8,k);
    }
    assert.equal(mod('get_enabled'),0);
    mod('set_enabled',1);
    assert.equal(mod('get_quality'),2);
});

test('Rate over distance prevents procedural playback even with emission disabled',()=>{
    for(const distance of [0,1]){
        const {call,scene}=smoke();
        const emission=call('get_emission'),main=call('get_main');
        scene.call(main.$type,'set_simulationSpace',main,[0]);
        scene.call(emission.$type,'set_rateOverDistanceMultiplier',emission,[distance]);
        scene.call(emission.$type,'set_enabled',emission,[0]);
        call('Play',false);
        assert.equal(call('get_proceduralSimulationSupported'),+!distance);
    }
});
