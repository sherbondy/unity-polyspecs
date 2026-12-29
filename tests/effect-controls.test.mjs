import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const {v,q}=polyMath(),kind='VFX.VisualEffect',assetType='VFX.VisualEffectAsset';
function setup(silent=false){
    const log=[];
    const properties=[
        {name:'Radius',type:'System.Single',kind:'Float',space:-1},
        {name:'Axis',type:'Vector3',kind:'Vector3',space:1},
        {name:'Map',type:'Texture2D',kind:'Texture',dimension:2},
        {name:'Curve',type:'AnimationCurve',kind:'AnimationCurve'},
        {name:'Ramp',type:'Gradient',kind:'Gradient'},
        {name:'View',type:'Matrix4x4',kind:'Matrix4x4'},
        {name:'Pulse',type:'System.Boolean',kind:'Bool'}
    ];
    const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    const defaults={Radius:1,Axis:{$v:[0,1,0]},Map:null,Pulse:1,
        Curve:{$curve:[[0,1,0,1,0,0,0],[1,2,1,0,0,0,0]],pre:8,post:8},
        Ramp:{$gradient:[[0,1,0,0],[1,0,1,0]],alpha:[[0,.4],[1,.2]],mode:0,space:-1},
        View:{$value:'Matrix4x4',data:identity}};
    const sample={name:'Ink',systems:['Fill','Glint'],particles:['Fill'],spawn:['Glint'],output:['Land'],
        events:['OnPlay','OnStop','Swirl'],properties,defaults};
    const make=(key,id)=>({id,name:'Object '+id,kind:'VFX.VFXRenderer',
        parts:[{color:[1,1,1,1]}],graph:{key,overrides:key==='v1'?['Radius']:[]}});
    const clip=(texture,width)=>({texture,seconds:.125,loop:true,delay:.125,gap:.125,
        frames:[[0,0,.5,1],[.5,0,1,1]],counts:[5,2],center:[0,width],size:[width,1]});
    const graphs={
        v0:{asset:'a',values:defaults,clip:clip('small',2)},
        v1:{asset:'a',values:{...defaults,Radius:2},clip:clip('big',4)},
        v2:{asset:'b',values:{Radius:3,Axis:.25},clip:clip('round',6)}
    };
    if(silent){delete graphs.v1.clip;graphs.v1.silent=true}
    const s=polyScene({v:1,graphAssets:{a:sample,b:{...sample,name:'Ring',defaults:{Radius:3,Axis:.25},
        properties:[properties[0],{name:'Axis',type:'System.Single',kind:'Float'}]}},
        graphs,graphTime:{limit:.25,step:1/60},curves:true,particles:true,values:true,collections:true,
        nodes:[make('v1',1),make('v0',2),make('v2',3),{id:4,name:'Empty'}],types:{}},[],{log:x=>log.push(x)});
    const f=s.map[1].fx,x=f.c;
    const call=(name,...args)=>s.call(kind,name,x,args);
    const manager=(name,...args)=>s.call('VFX.VFXManager',name,null,args);
    const a=call('get_visualEffectAsset'),b=s.map[3].fx.c.visualEffectAsset;
    const meta=(name,...args)=>s.call(assetType,name,a,args);
    const id=name=>s.call('Shader','PropertyToID',null,[name]);
    const tick=(n=1)=>{while(n-->0)s.tick(1/16)};
    return {s,f,x,a,b,call,manager,meta,id,log,tick};
}
test('An effect asset exposes typed properties and events independently of its instances',()=>{
    const {s,a,b,meta,id,call}=setup();
    assert.equal(a,s.map[2].fx.c.visualEffectAsset);
    assert.notEqual(a,b);
    assert.equal(s.decode({$graphAsset:'a'}),a);
    const fields=[0];
    meta('GetExposedProperties',fields);
    assert.equal(fields.length,7);
    assert.equal(fields[0].name,'Radius');
    assert.equal(fields[0].type,'System.Single');
    assert.equal(fields[0].$struct,true);
    fields[0].name='Changed';
    assert.equal(call('HasFloat',id('Radius')),1);
    assert.equal(call('HasInt','Radius'),0);
    assert.equal(call('HasVector3','Axis'),1);
    assert.equal(call('HasTexture','Missing'),0);
    assert.equal(meta('GetTextureDimension',id('Map')),2);
    assert.equal(call('GetTextureDimension','Map'),2);
    assert.equal(meta('GetExposedSpace',id('Axis')),1);
    assert.equal(meta('GetExposedSpace','Missing'),-1);
    assert.equal(call('HasSystem',id('Fill')),1);
    for(const [name,out] of [['GetEvents',['OnPlay','OnStop','Swirl']],['GetSystemNames',['Fill','Glint']],
        ['GetParticleSystemNames',['Fill']],['GetSpawnSystemNames',['Glint']],['GetOutputEventNames',['Land']]]){
        (name==='GetEvents'?meta:call)(name,fields);
        assert.deepEqual([...fields],out);
    }
    assert.throws(()=>meta('GetExposedProperties',null),{$type:'System.ArgumentNullException'});
});
test('Captured variants switch in place on parameter edits and restore the asset default',()=>{
    const {s,f,call,id,tick,log}=setup();
    tick(4);
    assert.equal(f.quad.width,4);
    assert.equal(f.count,2);
    call('SetFloat',id('Radius'),1);
    assert.equal(f.cfg.frames[0].texture,'small');
    assert.equal(f.quad.width,2);
    assert.equal(f.count,2);
    assert.equal(f.clock,.125);
    call('SetFloat','Radius',2);
    assert.equal(f.cfg.frames[0].texture,'big');
    assert.equal(f.count,2);
    assert.equal(s.map[2].fx.c.values.Radius,1);
    call('SetInt','Radius',112);
    call('SetInt','Missing',5);
    assert.equal(call('HasInt','Missing'),0);
    assert.equal(call('GetFloat','Radius'),2);
    call('ResetOverride',id('Radius'));
    assert.equal(call('GetFloat','Radius'),1);
    assert.equal(f.cfg.frames[0].texture,'small');
    call('SetFloat','Radius',3);call('SetFloat','Radius',4);
    assert.equal(call('GetFloat','Radius'),4);
    assert.equal(f.cfg.frames[0].texture,'big');
    assert.equal(log.filter(x=>x.includes('No capture for')).length,1);
});
test('Graph asset replacement preserves explicit matching overrides, seed and default event',()=>{
    const {a,b,call,f,id,tick}=setup();
    tick(4);assert.equal(f.count,2);
    call('set_startSeed',434);
    call('set_resetSeedOnPlay',0);
    call('SetFloat','Radius',1);
    call('SetVector3','Axis',v(3,4,5));
    call('set_initialEventID',id('Swirl'));
    call('set_visualEffectAsset',b);
    assert.equal(call('GetFloat','Radius'),1);
    assert.equal(call('GetFloat','Axis'),.25);
    assert.equal(call('HasVector3','Axis'),0);
    assert.equal(call('get_startSeed'),434);
    assert.equal(call('get_resetSeedOnPlay'),0);
    assert.equal(call('get_initialEventName'),'Swirl');
    assert.equal(call('get_initialEventID'),id('Swirl'));
    assert.equal(f.clock,-.125);
    call('ResetOverride','Radius');assert.equal(call('GetFloat','Radius'),3);
    call('set_visualEffectAsset',null);
    assert.equal(f.items.length,0);
    assert.equal(call('HasAnySystemAwake'),0);
    call('set_visualEffectAsset',a);
    assert.equal(call('GetFloat','Radius'),1);
    call('Reinit');tick(2);
    assert.equal(call('get_aliveParticleCount'),5);
});
test('Vectors, matrix rows, curved and gradient values have independent ownership even on clone',()=>{
    const {call,id,f,s}=setup();
    const axis=v(2,3,4);
    call('SetVector3','Axis',axis);
    axis.y=99;
    assert.deepEqual(call('GetVector3',id('Axis')),v(2,3,4));
    let matrix=call('GetMatrix4x4','View');
    assert.equal(matrix.$type,'Matrix4x4');
    s.call('Matrix4x4','set_Item',matrix,[0,0,9]);
    assert.equal(s.call('Matrix4x4','get_Item',call('GetMatrix4x4','View'),[0,0]),1);
    call('SetMatrix4x4','View',matrix);
    assert.equal(s.call('Matrix4x4','get_Item',call('GetMatrix4x4','View'),[0,0]),9);
    const curve=call('GetAnimationCurve','Curve');
    curve.keys[0].value=2;
    assert.equal(call('GetAnimationCurve','Curve').keys[0].value,1);
    call('SetAnimationCurve','Curve',curve);
    curve.keys[0].value=3;
    assert.equal(call('GetAnimationCurve','Curve').keys[0].value,2);
    const ramp=call('GetGradient','Ramp');
    ramp.colorKeys[0].color.r=.5;
    assert.equal(call('GetGradient','Ramp').colorKeys[0].color.r,1);
    call('SetGradient','Ramp',ramp);
    ramp.colorKeys[0].color.r=.75;
    assert.equal(call('GetGradient','Ramp').colorKeys[0].color.r,.5);
    const texture={$type:'Texture2D',$asset:true};
    call('SetTexture','Map',texture);
    call('SetTexture','Map',{$type:'Cubemap',dimension:4});
    assert.equal(call('GetTexture','Map'),texture);
    for(const [type,field] of [['Gradient','Ramp'],['Texture','Map'],['AnimationCurve','Curve']])
        assert.throws(()=>call('Set'+type,field,null),{$type:'System.ArgumentNullException'});
    const child=s.call('Object','Instantiate',null,[f.n.components.GameObject]).$node.fx;
    assert.equal(child.c.visualEffectAsset,f.c.visualEffectAsset);
    for(const [type,field] of [['Gradient','Ramp'],['Texture','Map'],['AnimationCurve','Curve'],['Matrix4x4','View']]){
        assert.deepEqual(s.call(kind,'Get'+type,child.c,[field]),call('Get'+type,field));
        call('ResetOverride',field);
        assert.notDeepEqual(s.call(kind,'Get'+type,child.c,[field]),call('Get'+type,field));
    }
});
test('Manual simulation advances paused effects and a single-step request runs once per update',()=>{
    const {f,call,tick,id}=setup();
    call('set_pause',1);call('set_playRate',2);
    call('AdvanceOneFrame');call('AdvanceOneFrame');tick();
    assert.equal(f.clock,0);
    tick(3);assert.equal(f.clock,0);
    call('Simulate',.0625,2);
    assert.equal(f.count,2);assert.equal(f.clock,.125);
    call('Simulate',.125,0x80000001); // 715,827,883 complete periods
    assert.equal(f.clock,.125);
    call('Stop');call('Simulate',.125,2);assert.equal(call('HasAnySystemAwake'),0);
    call('SendEvent','Unknown');assert.equal(call('HasAnySystemAwake'),0);
    call('SendEvent',id('OnPlay'));assert.equal(call('HasAnySystemAwake'),1);
    call('SendEvent',id('OnStop'));assert.equal(call('HasAnySystemAwake'),0);
});
test('Fixed, clamped and unscaled playback use the asset update mode and live VFX settings',()=>{
    const {a,f,tick,manager,s}=setup();
    manager('set_fixedTimeStep',.125);
    manager('set_maxDeltaTime',.25);
    assert.equal(manager('get_fixedTimeStep'),.125);
    assert.equal(manager('get_maxDeltaTime'),.25);
    a.row.update=0;
    tick();assert.equal(f.clock,-.125);tick();assert.equal(f.clock,0);
    s.time.timeScale=0;tick(2);assert.equal(f.clock,0);
    a.row.update=6;tick(2);assert.equal(f.clock,.125);
    a.row.update=3;manager('set_maxDeltaTime',.03125);tick(2);
    assert.equal(f.clock,.1875);
    a.row.culling=1;f.n.visible=false;
    tick(2);assert.equal(f.clock,.1875);
    a.row.culling=0;tick(2);assert.equal(f.clock,-.125);
});
test('Runtime effects can join and leave the manager, pool their renderer and retain asset identity',()=>{
    const {a,s,manager,tick}=setup(),n=s.map[4];
    const x=s.call('GameObject','AddComponent',n.components.GameObject,[],'VFX.VisualEffect');
    assert.equal(x.$node,n);
    assert.equal(x.visualEffectAsset,null);
    assert.equal(manager('GetComponents').length,4);
    s.call(kind,'set_visualEffectAsset',x,[a]);tick(2);
    assert.equal(n.fx.cfg.frames[0].texture,'small');
    assert.equal(n.fx.count,5);
    s.call('Behaviour','set_enabled',x,[0]);tick();
    assert.equal(manager('GetComponents').length,3);
    assert.equal(n.fx.items.length,0);
    s.call('Behaviour','set_enabled',x,[1]);tick(2);
    assert.ok(manager('GetComponents').includes(x));
    assert.equal(n.fx.count,5);
    s.call('GameObject','SetActive',n.components.GameObject,[0]);
    assert.equal(manager('GetComponents').length,3);
    assert.equal(n.fx.items.length,0);
});
function observed(){
    const t=setup(),{s,f}=t;
    const counts=(count,loop,delta)=>[loop>0,count,[count,81,count===0,2,4,8,1,1.5,2],
        [loop,count===42,7,.125,delta,.25,'+',.5,3,-1]];
    f.clip.counters={particles:['Fill'],spawn:['Glint'],runs:[
        [2,counts(0,0,0)],[1,counts(42,2,.25)],[1,counts(15,3,.375)],[1,counts(0,1,.5)]]};
    const state=(obj,name,...a)=>s.call('VFX.VFXSpawnerState',name,obj,a);
    return {...t,state};
}
test('System samples distinguish lead, visible, repeat delay and termination',()=>{
    const {id,call,f}=observed();
    assert.equal(call('HasAnySystemAwake'),0);
    call('Simulate',.125,2);
    assert.equal(call('get_aliveParticleCount'),42);
    const info=call('GetParticleSystemInfo',id('Fill'));
    assert.equal(info.capacity,81);
    assert.equal(info.aliveCount,42);
    assert.equal(info.sleeping,0);
    assert.deepEqual(info.bounds.size,v(2,3,4));
    assert.deepEqual(info.bounds.min,v(1,2.5,6));
    info.bounds.center.x=77;
    assert.equal(call('GetParticleSystemInfo','Fill').bounds.center.x,2);
    call('Simulate',.125);
    assert.equal(f.items.length,0);
    assert.equal(call('GetParticleSystemInfo','Fill').aliveCount,15);
    assert.equal(call('HasAnySystemAwake'),1);
    call('Simulate',.125,1024*3+2);
    assert.equal(call('get_aliveParticleCount'),42);
    call('Stop');
    call('Simulate',1);
    assert.equal(call('GetParticleSystemInfo','Fill').sleeping,1);
    assert.equal(call('HasAnySystemAwake'),0);
    call('Play');
    assert.equal(call('GetSpawnSystemInfo','Glint').loopState,0);
});
test('Spawn snapshots allocate or populate a supplied object without aliasing the bake',()=>{
    const {s,state,call,id}=observed();
    const out=state(null,'.ctor');
    assert.equal(state(out,'get_loopDuration'),Infinity);
    assert.equal(state(out,'get_playing'),0);
    assert.equal(state(out,'get_spawnCount'),0);
    assert.equal(state(out,'get_loopCount'),-1);
    call('Simulate',.25,1);
    const live=call('GetSpawnSystemInfo','Glint');
    assert.equal(state(live,'get_newLoop'),1);
    assert.equal(state(live,'get_playing'),1);
    assert.equal(state(live,'get_spawnCount'),7);
    state(live,'set_spawnCount',13);state(live,'set_playing',0);
    assert.equal(state(live,'get_loopState'),0);
    assert.equal(call('GetSpawnSystemInfo',id('Glint'),out),undefined);
    assert.equal(state(out,'get_playing'),1);
    assert.equal(state(out,'get_spawnCount'),7);
    assert.equal(state(out,'get_loopCount'),-1);
    call('Simulate',.125);
    call('GetSpawnSystemInfo',id('Glint'),out);
    assert.equal(state(out,'get_loopState'),3);
    assert.equal(state(out,'get_playing'),0);
    assert.equal(state(live,'get_spawnCount'),13);
    state(out,'set_playing',1);
    assert.equal(state(out,'get_loopState'),2);
    s.call('System.IDisposable','Dispose',out,[]);
    assert.throws(()=>state(out,'get_spawnCount'));
    assert.throws(()=>call('GetSpawnSystemInfo',id('Glint'),out));
    assert.throws(()=>call('GetSpawnSystemInfo',id('Glint'),null));
});
test('Missing system histories never synthesize per-system observations',()=>{
    const {call,f}=observed();
    assert.throws(()=>call('GetParticleSystemInfo','Glint'));
    assert.throws(()=>call('GetSpawnSystemInfo','Fill'));
    delete f.clip.counters;
    assert.throws(()=>call('GetParticleSystemInfo','Fill'));
    assert.throws(()=>call('GetSpawnSystemInfo','Glint'));
});

test('Requesting a zero length spawner phase advances to the next valid loop boundary',()=>{
    const {state,call}=observed();
    const f=call('GetSpawnSystemInfo','Glint');
    state(f,'set_loopCount',2);
    state(f,'set_loopIndex',0);
    for(const key of ['delayAfterLoop','delayBeforeLoop','loopDuration'])state(f,'set_'+key,0);
    state(f,'set_playing',1);
    assert.equal(state(f,'get_loopIndex'),1);
    assert.equal(state(f,'get_loopState'),1);
    assert.equal(state(f,'get_playing'),0);
    assert.equal(state(f,'get_newLoop'),1);
    state(f,'set_loopState',2);
    assert.equal(state(f,'get_loopIndex'),1);
    assert.equal(state(f,'get_loopState'),3);
    const last=call('GetSpawnSystemInfo','Glint');
    state(last,'set_loopIndex',1);
    state(last,'set_loopCount',2);
    for(const key of ['delayAfterLoop','delayBeforeLoop','loopDuration'])state(last,'set_'+key,0);
    state(last,'set_loopState',3);
    assert.equal(state(last,'get_loopIndex'),2);
    assert.equal(state(last,'get_loopState'),0);
    assert.equal(state(last,'get_newLoop'),0);
    state(f,'set_loopDuration',1);
    state(f,'set_playing',1);
    assert.equal(state(f,'get_playing'),1);
    state(f,'set_delayBeforeLoop',.25);
    state(f,'set_loopState',1);
    assert.equal(state(f,'get_loopState'),1);
    assert.equal(state(f,'get_playing'),0);
});

test('Leaving an empty delay rolls a spawner into its next live phase exactly once',()=>{
    const {state,call}=observed();
    for(const before of [0,.25])for(const duration of [0,.5])for(const after of [0,.75]){
        const f=call('GetSpawnSystemInfo','Glint');
        for(const [key,value]of Object.entries({loopCount:3,loopIndex:0,delayBeforeLoop:before,
                loopDuration:duration,delayAfterLoop:after}))state(f,'set_'+key,value);
        state(f,'set_loopState',3);
        assert.equal(state(f,'get_loopIndex'),after?0:1);
        assert.equal(state(f,'get_loopState'),after?3:duration&&!before?2:1);
        if(!after)assert.equal(state(f,'get_newLoop'),1);
    }
});

test('An OnStop initial event suppresses Play and Reinit, but a later explicit Play uses the captured sheet',()=>{
    const {call,id,f,tick,log,s,x}=setup();
    call('set_initialEventID',id('OnStop'));
    call('Reinit');tick(5);
    assert.equal(call('HasAnySystemAwake'),0);
    assert.equal(f.items.length,0);
    s.call('Behaviour','set_enabled',x,[0]);
    s.call('Behaviour','set_enabled',x,[1]);tick(4);
    assert.equal(call('HasAnySystemAwake'),0);
    call('Play');tick(3);
    assert.equal(call('HasAnySystemAwake'),1);
    assert.equal(f.items.length,1);
    assert.deepEqual(log,[]);
});

test('A silent authored state can reveal a captured override while remaining dark after explicit Stop',()=>{
    const {s,call,f,tick,log}=setup(true);
    tick(3);
    assert.equal(call('HasAnySystemAwake'),0);
    assert.equal(f.items.length,0);
    call('SetFloat','Radius',1);tick(3);
    assert.equal(f.items.length,1);
    assert.equal(f.cfg.frames[0].texture,'small');
    call('SetFloat','Radius',2);
    assert.equal(f.items.length,0);
    assert.equal(call('HasAnySystemAwake'),0);
    call('Stop');
    call('SetFloat','Radius',1);tick(3);
    assert.equal(f.items.length,0);
    call('Play');tick(3);
    assert.equal(f.items.length,1);
    assert.deepEqual(log,[]);
    s.physics.close();
});
