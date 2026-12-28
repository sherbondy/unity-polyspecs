import {polyScene,polyMath} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

function smoke(){
    const scene=polyScene({v:1,dt:.02,curves:true,particles:true,particleApi:true,nodes:[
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
