import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyGraphWarmup} from '../tools/runtime.mjs';

function capture(params={},graph={}){
    const clip={texture:'sheet',seconds:.125,loop:true,delay:.25,gap:.125,
        frames:[[0,0,.5,1],[.5,0,1,1]],counts:[3,1],center:[0,1],size:[2,1],...params};
    const s=polyScene({v:1,graphs:{v0:{clip}},curves:true,particles:true,nodes:[
        {id:1,kind:'VFX.VFXRenderer',parts:[{color:[1,1,1,1]}],graph:{key:'v0',...graph}}
    ]},[]);
    const n=s.map[1],f=n.fx,call=(name,...args)=>s.call('VFX.VisualEffect',name,f.c,args);
    const step=(count=1)=>{for(let i=0;i<count;i++)s.tick(1/16)};
    return {s,f,n,clip,call,step,geometry:()=>s.particles.geometry(n)};
}

test('A delayed graph submits a single quad per burst and skips the blank intervals',()=>{
    const {step,call,geometry,clip,f}=capture();
    step(3);assert.equal(geometry().size,0);assert.equal(call('get_aliveParticleCount'),0);
    step();assert.equal(geometry().size,1);assert.equal(call('get_aliveParticleCount'),3);
    const quad=f.items[0];
    assert.equal(geometry().get('sheet').vertices.length,48);
    step(2);assert.equal(call('get_aliveParticleCount'),1);
    assert.deepEqual(f.cfg.frames[0].uv,clip.frames[1]);
    step(2);assert.equal(geometry().size,0);assert.equal(f.count,0);
    step(2);assert.equal(f.items[0],quad);assert.equal(f.count,3);
    step(18);assert.equal(f.items[0],quad);assert.equal(f.count,3);
});
test('Stopping in a delay cancels the pending burst and play restarts its clock',()=>{
    const {f,call,step}=capture();
    step(2);call('Stop');step(30);assert.equal(f.items.length,0);
    call('Play');call('set_pause',1);step(8);assert.equal(f.items.length,0);
    call('set_pause',0);call('set_playRate',2);step(2);assert.equal(f.count,3);
    call('Stop');step();assert.equal(f.count,1);step(18);assert.equal(f.count,0);
    call('Play');step(4);call('Stop');step(10);assert.equal(f.count,0);
});
test('One-shot and older graph caches finish or loop without the new delay metadata',()=>{
    const {f,step,call}=capture({delay:undefined,gap:undefined,loop:false},{auto:false});
    step();assert.equal(f.items.length,0);call('Play');step(2);assert.equal(f.count,1);
    step(2);assert.equal(f.items.length,0);call('Reinit');step();assert.equal(f.count,3);
    const old=capture({delay:undefined,gap:undefined});
    old.step(8);assert.equal(old.f.count,3);
});

function atlasDoc(){
    const textures={},textureInfo={},graphs={};
    function add(id,width,height,loop=false,flow=null){
        graphs[id]={clip:{texture:id,loop,flow}};
        textureInfo[id]={width,height};textures[id]='encoded';
        if(flow){textureInfo[flow]={width,height};textures[flow]='flow'}
    }
    return {doc:{graphs,textureInfo,textures},add};
}
test('Speculative effect decoding prioritizes small looping feedback and yields to foreground draws',()=>{
    const {doc,add}=atlasDoc();
    add('large',1024,1024);
    add('pulse',220,240);
    add('hold',248,384,true);
    add('ripple',192,192,false,'motion');
    doc.graphs.secondCopy={clip:{texture:'hold'}};
    doc.graphs.missing={};
    const pending=[],requested=[],seen=new Set();
    const tick=polyGraphWarmup(doc,true,(id,done)=>{
        pending.push(done);requested.push(id);seen.add(id);
    },id=>seen.has(id));
    assert.deepEqual(requested,[]);
    assert(tick());
    assert.deepEqual(requested,['hold']);
    assert(tick());
    assert.deepEqual(requested,['hold','pulse']);
    tick();tick();
    assert.equal(pending.length,2);
    seen.add('ripple');
    pending.shift()();
    assert(tick());
    assert.deepEqual(requested,['hold','pulse','motion']);
    pending.shift()();
    assert.equal(tick(),false);
    assert.deepEqual(requested,['hold','pulse','motion','large']);
    assert.equal(pending.length,2);
});
test('At most 6 MiB of RGBA base levels are prefetched. Refraction pairs are admitted atomically',()=>{
    const {doc,add}=atlasDoc();
    add('clouds',1024,1024);
    add('paired',1024,768,true,'vectors');
    add('far',1024,1024,true);
    add('unknown',0,512);
    const ids=[];
    const step=polyGraphWarmup(doc,true,(id,done)=>{ids.push(id);done()},()=>false);
    for(let i=0;i<12;i++)step();
    assert.deepEqual(ids,['clouds']);
    const test=atlasDoc();
    test.add('paired',1024,768,true,'vectors');
    const order=[];
    const load=useBackdrop=>polyGraphWarmup(test.doc,useBackdrop,(id,done)=>{order.push(id);done()},()=>false);
    const panels=load(true);
    assert.equal(panels(),true);
    assert.equal(panels(),false);
    assert.deepEqual(order,['paired','vectors']);
    order.length=0;
    assert.equal(load(false)(),false);
    assert.deepEqual(order,['paired']);
});
