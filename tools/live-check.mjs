// Exercise a locally built, trusted player and a real Unity Play Mode session.
// Only loopback connections. No key, full frame or joint coordinates are logged.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import WebSocket from 'ws';
import assert from 'node:assert/strict';
import {hand} from './hands.mjs';

const path=resolve(process.argv[2],'Assets/Bridge.js');
const bundle=readFileSync(path,'utf8');
const cutoff=bundle.lastIndexOf('\npolyHost(polyConfig,');
if(cutoff<1)throw Error('Expected a Play to Lens project');
const scene={createSceneObject(){
    return {setParent(){},getTransform(){return {setLocalPosition(){}}},createComponent(){return {textFill:{}}},destroy(){}};
}};
const io={createWebSocket(url){
    if(!/^ws:\/\/127\.0\.0\.1:756[89]\/?$/.test(url))throw Error('Conformance only targets a local editor');
    return new WebSocket(url);
}};
const Base64={encode:a=>Buffer.from(a).toString('base64'),decode:a=>new Uint8Array(Buffer.from(a,'base64'))};
const {polyLive,config,polyScene}=runInNewContext(bundle.slice(0,cutoff)+'\n;({polyLive,config:polyConfig,polyScene})',
    {global:{scene},script:{getSceneObject(){},createEvent(){return {bind(){}}}},isNull:()=>false,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
    TextEncoder,TextDecoder,Base64,crypto:webcrypto,requireAsset(){},require:m=>{assert.equal(m,'LensStudio:InternetModule');return io}},
    {timeout:3000,filename:'Player.js'});
let sceneCount=0,updates=0,state;
const messages=[];
const bridge=polyLive(config,(data,program)=>{
    sceneCount++;
    console.log('Received',data.name,data.nodes.length,'objects');
    return state=polyScene(data,program,{sync(){updates++}});
},s=>console.log(s.slice(0,120)),(topic,value)=>messages.push([topic,value]));
const timer=setInterval(()=>bridge.tick(.02),20);
async function until(check,title,ms=5000){
    const end=Date.now()+ms;
    while(!check()){
        if(Date.now()>end)throw Error('Timed out waiting for '+title);
        await delay(40);
    }
}
try{
    await until(()=>!!state,'Unity snapshot',8000);
    if(state.doc.name!=='Orbit Foundry')throw Error('Run Orbit Foundry in Play Mode');
    const count=()=>state.nodes.find(n=>n.name==='Count').label.text;
    await until(()=>count()==='0 / 3','clean round');
    const visuals=state.nodes.filter(n=>n.raw.livePointer).map(n=>n.raw.livePointer);
    assert.equal(visuals.length,2);
    let localFrames=0;
    for(const d of visuals){
        const x=d.hand===2?.34:-.34;
        const frame=hand(d.hand,x,-.3,-.81,false,{ray:[-.176,-.52,-2,0,0,1]});
        // This code runs synchronously. Neither the relay nor Unity has a
        // chance to answer until the next turn of the event loop.
        for(let i=0;i<32;i++){
            const tip=x+.002*i;
            frame.joints[70]=tip;
            bridge.spatial(frame);bridge.tick(.008);
            const beam=state.map[d.beam],index=state.map[d.index];
            assert.ok(state.active(beam)&&state.active(index));
            assert.ok(Math.abs(state.world(beam).p.x-(tip+x)*.5)<.00001);
            assert.ok(Math.abs(state.world(index).p.x-tip)<.00001);
            localFrames++;
        }
        bridge.spatial({slot:d.hand,cancel:true});bridge.tick(.008);
        assert.equal(state.active(state.map[d.art]),false);
    }
    const sample=async(slot,index,held,curl=0)=>{
        const target=state.nodes.find(n=>n.name===index);
        const p=target?state.world(target).p:{x:.8,y:.1,z:0};
        bridge.spatial(hand(slot,p.x,p.y,p.z,held,{curl}));
        await delay(170);
    };
    await sample(2,null,false,24);await delay(320);
    assert.ok(state.nodes.some(n=>n.label?.text==='Hide paths'));
    bridge.spatial({slot:2,cancel:true});
    for(let i=0;i<3;i++){
        const slot=i%2+1;
        await sample(slot,'Planet '+i,false);
        await sample(slot,'Planet '+i,true);
        await sample(slot,'Dock '+i,true);
        await sample(slot,'Dock '+i,false);
        bridge.spatial({slot,cancel:true});
        await until(()=>count()===(i+1)+' / 3','matching socket '+i);
    }
    await until(()=>messages.some(([key])=>key==='foundry.complete'),'game event');
    await sample(2,'Reset',false);
    await until(()=>count()==='0 / 3','reset from direct poke');
    assert.ok(updates>sceneCount);
    console.log(JSON.stringify({encrypted:!!config.lan,sceneCount,updates,localFrames,guide:true,docked:3,reset:true,won:true}));
}finally{clearInterval(timer);bridge.close()}
