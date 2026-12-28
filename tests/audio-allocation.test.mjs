import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// Simulate the finite pool of Lens output devices. Releasing a low
// priority speaker after acquiring a replacement is already too late.
function arena(channels,autoplay=0){
    const events=[],owners=new Set();
    const nodes=Array.from({length:6},(_,i)=>({id:i+1,name:'Speaker '+i,
        speakers:[{clip:{$sound:0},priority:100-i,playOnAwake:i<autoplay,loop:true}]}));
    nodes[0].scripts=[{type:'Cues',enabled:true,fields:{}}];
    const doc={v:1,dt:.02,mixers:[],types:{Cues:{Update:0,LateUpdate:1}},nodes,
        voices:{sampleRate:48000,clips:[{name:'Bell',track:'bell',length:2,samples:96000,frequency:48000,channels:1}],
            groups:[],environment:true,realVoices:channels,virtualVoices:32}};
    const adapter={sync(s){
        const frame=[];
        for(const n of s.nodes)for(const c of n.speakers||[])for(const v of c.sound.voices){
            if(!v.started||v.virtual||v.paused)continue;
            if(!owners.has(v)){
                if(owners.size>=channels)throw Error('Output pool exhausted at '+s.time.frameCount);
                owners.add(v);
                v.release=()=>{owners.delete(v);v.release=null};
            }
            frame.push([n.id,v.position]);
        }
        events.push(frame);
    }};
    const call=(s,id,name,...args)=>s.call('AudioSource',name,s.map[id].speakers[0],args);
    const methods=[s=>{
        if(s.time.frameCount===1)for(let i=1;i<=3;i++)call(s,i,'Play');
        if(s.time.frameCount===2)for(let i=4;i<=6;i++)call(s,i,'Stop');
    },s=>{
        if(s.time.frameCount===1)for(let i=4;i<=6;i++)call(s,i,'Play');
        if(s.time.frameCount===2)call(s,1,'set_priority',0);
    }];
    const s=polyScene(doc,methods,adapter);
    const step=()=>{s.tick(1/60);assert(!s.exceptionCount);return events.at(-1)};
    return {events,owners,s,step};
}

test('Voices from initial activation respect the output limit before the first tick',()=>{
    const {events,owners,s}=arena(2,6);
    assert.deepEqual(events[0],[[5,0],[6,0]]);
    assert.equal(owners.size,2);
    s.sounds.close();
    assert.equal(owners.size,0);
});

test('Same-frame plays in Update and LateUpdate compete for outputs before presentation',()=>{
    const {s,step,owners}=arena(2);
    assert.deepEqual(step(),[[5,0],[6,0]]);
    assert.equal(owners.size,2);
    assert.deepEqual(step(),[[1,800],[3,800]]);
    assert.equal(owners.size,2);
    s.sounds.stop(s.map[3].speakers[0]);
    assert.deepEqual(step(),[[1,1600],[2,1600]]);
    assert.equal(owners.size,2);
    s.sounds.close();
    assert.equal(owners.size,0);
});
