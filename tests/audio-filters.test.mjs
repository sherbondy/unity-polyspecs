import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {polyScene,runtimeSource} from '../tools/runtime.mjs';

const near=(a,b,t=1e-6)=>assert(Math.abs(a-b)<=t,a+' vs '+b);
const room={reverbPreset:27,room:-600,roomHF:-100,roomLF:0,dryLevel:0,decayTime:1.4,decayHFRatio:.8,
    reflectionsLevel:-600,reflectionsDelay:.007,reverbLevel:-300,reverbDelay:.011,hfReference:5000,
    lfReference:250,diffusion:80,density:90};
const stages={
    AudioLowPassFilter:{values:{cutoffFrequency:5000,lowpassResonanceQ:1}},
    AudioHighPassFilter:{values:{cutoffFrequency:5000,highpassResonanceQ:1}},
    AudioEchoFilter:{values:{delay:1,decayRatio:.5,wetMix:1,dryMix:0}},
    AudioDistortionFilter:{values:{distortionLevel:.67}},
    AudioChorusFilter:{values:{delay:5,depth:.2,rate:3,dryMix:.5,wetMix1:.3,wetMix2:.2,wetMix3:.1}},
    AudioReverbFilter:{values:room,custom:27,presets:{4:{...room,reverbPreset:4,room:-1000}}},
    AudioReverbZone:{values:{...room,minDistance:2,maxDistance:12,reverbPreset:4},presets:{4:{...room,minDistance:10,maxDistance:15,reverbPreset:4}},custom:27}
};
function setup(types=[],master=[],config={}){
    const filters=names=>names.map(kind=>({kind,values:{},enabled:true}));
    const s=polyScene({v:1,scale:100,curves:true,types:{Track:{}},voices:{clips:[],groups:[],environment:true,filters:stages,...config},
        nodes:[{id:1,name:'Engine',p:[4,0,0],scripts:[{type:'Track',enabled:true,fields:{}}],speakers:[{playOnAwake:false}],filters:filters(types)},
            {id:2,name:'Ear',listener:{enabled:true},filters:filters(master)},{id:3,name:'Zone',p:[0,0,0]}]},[],{});
    const node=s.map[1],source=node.components.AudioSource,slot={source},fx=s.sounds.filters;
    const get=(x,k)=>s.call(x.$type,'get_'+k,x,[]);
    const set=(x,k,v)=>s.call(x.$type,'set_'+k,x,[v]);
    const advance=()=>s.sounds.tick(1/30);
    const process=(data,seek=false)=>{fx.process(slot,data,data.length/2,seek);return data};
    advance();
    return {s,node,source,slot,fx,get,set,advance,process};
}
const impulse=(n,level=.25)=>{const a=new Float32Array(n*2);a[0]=level;return a};
function checkSignal(a){
    assert(a.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    assert(a.some(v=>Math.abs(v)>1e-5));
}
test('Each filter preserves history across different queue sizes and clears on a seek',()=>{
    for(const t of Object.keys(stages).filter(t=>t!=='AudioReverbZone')){
        const {process}=setup([t]),all=impulse(6000);
        all[661]=-.2;
        const reference=process(all.slice());
        checkSignal(reference);
        assert.notDeepEqual(reference,all,t);
        const pieces=[];
        for(const [a,b] of [[0,16],[16,80],[80,116],[116,1702],[1702,5002],[5002,12000]])
            pieces.push(...process(all.slice(a,b),a===0));
        assert.equal(pieces.length,reference.length);
        pieces.forEach((x,i)=>near(x,reference[i],1e-7));
    }
});
test('Two audio queues keep independent echoes and preserve channel separation through the host',()=>{
    const {s,node,source}=setup(['AudioEchoFilter']);
    const stream=new Script(runtimeSource+'\npolySoundStream').runInNewContext({vec3:class {}});
    const results=[[],[]],sizes=[17,11,30,66];
    let n;
    const outputs=results.map(queue=>({control:{maxFrameSize:128,getPreferredFrameSize:()=>n,
        enqueueAudioFrame(data,shape){queue.push(...data.slice(0,2*shape.x))}}}));
    const driver=stream({},outputs);
    const play=[0,1].map(side=>{
        const q=driver.acquire({decoded:{frequency:48000,frames:12345,channels:2,spawn(){
            let sent=false;
            return (params,buffer)=>{
                const p=new Float64Array(params),a=new Float32Array(buffer);
                a.fill(0);if(!sent)a[side]=.5;
                sent=true;p[8]+=n;return n;
            };
        }}});
        const v={revision:0,position:0,clip:{frequency:48000}},slot={source,audio:{play(){}}};
        return ()=>driver.pump(q,slot,v,source.sound,false,false,s.sounds.filters);
    });
    assert.equal(node.audioFilters.length,1);
    for(n of sizes)for(const run of play)assert.equal(run(),n);
    assert.equal(results.length,2);
    const channels=new Set();
    for(const samples of results){
        const side=samples[96]?0:1;
        channels.add(side);
        samples.forEach((v,i)=>near(v,i===96+side ? .5 : i===192+side ? .25 : 0));
    }
    assert.equal(channels.size,2);
});
test('Source and listener effects have separate bypass switches and disabled filters discard stale echoes',()=>{
    const {s,source,set,process,node}=setup(['AudioEchoFilter'],['AudioDistortionFilter']);
    const echo=node.components.AudioEchoFilter;
    let got=process(impulse(70));
    assert.equal(got[0],0);assert(got[96]>.25);
    set(source,'bypassEffects',1);
    got=process(impulse(70));assert(got[0]>.25);assert.equal(got[96],0);
    set(source,'bypassListenerEffects',1);
    assert.deepEqual(process(impulse(70)),impulse(70));
    set(source,'bypassEffects',0);
    assert.equal(process(impulse(50))[96],.25);
    s.call('Behaviour','set_enabled',echo,[0]);
    assert.deepEqual(process(impulse(50)),impulse(50));
    s.call('Behaviour','set_enabled',echo,[1]);
    assert.deepEqual(process(new Float32Array(200)),new Float32Array(200));
});
test('Pass bands, cutoff curves, presets, component identity and listener position affect the filter chain',()=>{
    const {s,source,fx,set,get,node,advance,process}=setup(['AudioLowPassFilter']);
    const low=node.components.AudioLowPassFilter;
    assert.equal(s.decode({$id:1,$filter:0}),low);
    assert.equal(fx.attach(node,'AudioLowPassFilter'),null);
    set(low,'cutoffFrequency',-5);assert.equal(get(low,'cutoffFrequency'),10);
    set(low,'cutoffFrequency',550);
    const curve=get(low,'customCutoffCurve');
    near(curve.keys[0].value,540/21990);
    curve.keys[0].value=.25;
    assert.equal(get(low,'cutoffFrequency'),550);
    set(low,'customCutoffCurve',curve);
    near(get(low,'cutoffFrequency'),5507.5);
    set(low,'customCutoffCurve',{keys:[]});
    set(low,'customCutoffCurve',{keys:[{time:NaN,value:.5}]});
    set(low,'customCutoffCurve',{keys:[{time:0,value:Infinity}]});
    assert.throws(()=>set(low,'customCutoffCurve',null),/cannot be null/);
    near(get(low,'cutoffFrequency'),5507.5);
    near(get(low,'customCutoffCurve').keys[0].value,.25);
    const rms=hz=>{
        const track=Float32Array.from({length:8192},(_,i)=>.1*Math.sin(2*Math.PI*hz*Math.floor(i/2)/48000));
        return Math.sqrt(process(track,true).slice(1024).reduce((s,x)=>s+x*x,0)/7168);
    };
    assert(rms(120)>4*rms(18000));
    fx.detach(low);
    const high=fx.attach(node,'AudioHighPassFilter');
    assert(rms(18000)>4*rms(120));
    fx.detach(high);
    const reverb=fx.attach(node,'AudioReverbFilter');
    set(reverb,'dryLevel',-350);
    set(reverb,'reflectionsDelay',.042);
    set(reverb,'reverbPreset',4);
    assert.equal(get(reverb,'dryLevel'),-350);
    near(get(reverb,'reflectionsDelay'),.042);
    set(reverb,'room',-200);
    assert.equal(get(reverb,'room'),-1000);
    set(reverb,'reverbPreset',27);set(reverb,'room',-200);
    assert.equal(get(reverb,'room'),-200);
    fx.detach(reverb);
    const zone=fx.attach(s.map[3],'AudioReverbZone');
    set(zone,'reflectionsDelay',.05);
    set(zone,'room',-200);set(zone,'reverbPreset',4);
    near(get(zone,'reflectionsDelay'),.007);
    assert.equal(get(zone,'minDistance'),2);
    advance();
    assert(process(impulse(4000),true).slice(2).some(x=>x!==0));
    set(source,'bypassReverbZones',1);
    assert.deepEqual(process(impulse(4000),true),impulse(4000));
    set(source,'bypassReverbZones',0);
    s.call('Transform','set_position',s.map[2].components.Transform,[{x:25,y:0,z:0}]);
    advance();
    assert.deepEqual(process(impulse(4000),true),impulse(4000));
});

test('Destroying an audio stage keeps sibling scripts, the source and the node enabled through end of frame',()=>{
    const {s,node,source}=setup(['AudioEchoFilter','AudioLowPassFilter']);
    const echo=node.components.AudioEchoFilter,low=node.components.AudioLowPassFilter;
    s.call('Object','Destroy',null,[echo]);
    assert.equal(s.active(node),true);
    assert.equal(node.scripts[0].$enabled,true);
    s.tick(1/30);
    assert.ok(echo.$dead);
    assert.equal(node.scripts[0].$enabled,true);
    assert.equal(s.active(node),true);
    assert.equal(node.components.AudioLowPassFilter,low);
    assert.equal(node.components.AudioSource,source);
    assert.equal(node.audioFilters.length,1);
});
