import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {polyScene} from './runtime.mjs';

export function character({events=[],hooks={},play=false}={}){
    const clips=[1,.5].map((time,index)=>({
        name:index?'B':'A',time,legacy:true,tracks:[
            {id:1,key:'p.x',values:[0,index?4:2]},
            {id:2,key:'p.y',values:[0,index?6:3]}
        ],events:index?[]:events
    }));
    const states=clips.map(({name},i)=>({name,motion:i,speed:1,weight:0,write:true,transitions:[]}));
    const animator={legacy:true,play,parameters:[],clips,
        layers:[{name:'Base Layer',initial:0,weight:1,any:[],states}]};
    const receivers=Object.keys(hooks);
    const listener={$events:Object.fromEntries(receivers.map((k,i)=>[k,[i,'event']]))};
    const scene={v:1,animation:true,animationEvents:true,legacyAnimation:true,clipEdits:true,clipPlayables:true,curves:true,
        types:{Listener:listener},nodes:[
            {id:1,name:'Puppet',animator,scripts:receivers.length?[{type:'Listener'}]:[]},
            {id:2,parent:1,name:'Hand'}
        ]};
    const s=polyScene(scene,Object.values(hooks));
    const actor=s.map[1].animator;
    const call=(method,...args)=>s.call('Animation',method,actor,args);
    const state=(h,k,...args)=>s.call('AnimationState',k,typeof h==='string'?call('get_Item',h):h,args);
    const tick=(dt=.125)=>{s.animation.update(actor,dt);return s.map[1].p.x};
    const set=(key,value,h='A')=>state(h,'set_'+key,value);
    const get=(key,h='A')=>state(h,'get_'+key);
    const sample=()=>{
        call('Sample');
        return [s.map[1].p.x,s.map[2].p.y];
    };
    return {actor,s,call,state,tick,set,get,sample};
}

export function compareClocks({unity,runs}){
    assert.match(unity,/^6000\.7\./);
    assert.equal(runs.length,47);
    assert.equal(new Set(runs.map(run=>run.label)).size,runs.length);
    let count=0,maxError=0;
    const errors=[];
    for(const {label,dt,frames} of runs){
        assert(dt===.125||dt===.0625);
        assert.equal(frames.length,dt===.125?9:20);
        const {tick,call,get,set,s}=character();
        for(const key of ['A','B'])set('wrapMode',1,key);
        s.map[1].p.x=20;
        if(dt===.125&&label!=='empty'&&label!=='idleCross')call('Play','A');
        switch(label){
            case "once":set('time',.75,'A');break;
            case "loop":set('wrapMode',2,'A');set('time',.75,'A');break;
            case "ping":set('wrapMode',4,'A');set('time',.75,'A');break;
            case "overshoot":set('time',.7,'A');break;
            case "pause":set('time',.85,'A');set('speed',0,'A');break;
            case "start":set('time',1,'A');break;
            case "reverse":set('time',.25,'A');set('speed',-1,'A');break;
            case "zero":set('time',0,'A');set('speed',-1,'A');break;
            case "quick":set('time',.5,'A');call('CrossFade',"B",.125);break;
            case "blend":set('time',.5,'A');call('Blend',"B",.25,.25);break;
            case "long":set('time',.625,'A');call('CrossFade',"B",.5);break;
            case "empty":call('PlayQueued',"B");break;
            case "idleCross":call('CrossFadeQueued',"B",.25);break;
            case "playNow":set('time',.25,'A');call('PlayQueued',"B",2);break;
            case "complete":set('time',.5,'A');call('PlayQueued',"B");break;
            case "late":set('time',.95,'A');call('PlayQueued',"B");break;
            case "wait":set('time',.5,'A');set('speed',0,'A');call('PlayQueued',"B");break;
            case "lateLoop":set('time',1.75,'A');set('wrapMode',2,'A');call('PlayQueued',"B");break;
            case "ready":set('time',.75,'A');call('CrossFadeQueued',"B",.25);break;
            case "instant":set('time',.875,'A');call('CrossFadeQueued',"B",.25);break;
            case "backwards":set('time',.25,'A');set('speed',-1,'A');call('PlayQueued',"B");break;
            case "fadeNearEnd":set('time',.75,'A');call('Blend',"A",.3,.5);break;
            case "chain":set('time',.875,'A');call('PlayQueued',"B");call('PlayQueued',"A");break;
            case "crosschain":set('time',.625,'A');call('CrossFadeQueued',"B",.25);call('CrossFadeQueued',"A",.25);break;
            case "stop":set('time',.75,'A');call('PlayQueued',"B");call('Stop',);break;
            case "interrupt":set('time',.5,'A');call('PlayQueued',"B");call('Play',"A");break;
            case "quarter":call('CrossFade',"A",.25);break;
            case "eighth":call('CrossFade',"A",.125);break;
            case "threeEighths":call('CrossFade',"A",.375);break;
            case "half":call('CrossFade',"A",.5);break;
            case "threeQuarters":call('CrossFade',"A",.75);break;
            case "whole":call('CrossFade',"A",1);break;
            case "fifth":call('CrossFade',"A",.2);break;
            case "mid":call('Play',"A");set('time',.6875,'A');call('CrossFade',"A",.25);break;
            case "fadeOut":call('Play',"A");set('time',.5,'A');call('Blend',"A",0,.25);break;
            case "later":call('Play',"A");set('time',.9375,'A');call('CrossFade',"A",.25);break;
            case "fromA":call('Play',"B");call('CrossFade',"A",.25);break;
            case "blended":call('Blend',"A",.4,.25);break;
            case "reverseFade":set('speed',-1,'A');set('time',1,'A');call('CrossFade',"A",.25);break;
            case "lowerWeight":call('Play',"A");set('time',.75,'A');call('Blend',"A",.3,.5);break;
            case "queue":call('Play',"A");set('time',.5,'A');call('CrossFadeQueued',"B",.2);break;
            case "reverseQueue":call('Play',"A");set('time',.5,'A');set('speed',-1,'A');call('CrossFadeQueued',"B",.2);break;
            case "queuedLoop":call('Play',"A");set('wrapMode',2,'A');set('time',.75,'A');call('PlayQueued',"B");break;
            case "loopFade":call('Play',"A");set('wrapMode',2,'A');set('time',.75,'A');call('CrossFadeQueued',"B",.25);break;
            case "changeWeight":call('Play',"A");set('time',.5,'A');call('CrossFadeQueued',"B",.25);call('Blend',"A",.25,.2);break;
            case "queuedSeek":{call('Play',"A");set('time',.5,'A');const w=call('CrossFadeQueued',"B",.125);set('time',.1875,w);set('speed',.75,w);break;}
            case "thirdEntry":call('Play',"A");set('time',.625,'A');call('CrossFade',"B",.125);call('CrossFadeQueued',"A",.125);break;
            default:throw Error('Unknown clock trial '+label);
        }
        for(const [index,reference] of frames.entries()){
            if(index)tick(dt);
            const actual=[];
            for(const slot of call('GetEnumerator').values){
                if(!get('enabled',slot))continue;
                actual.push({clip:get('clip',slot).name,queued:slot!==call('get_Item','A')&&slot!==call('get_Item','B'),
                    time:get('time',slot),weight:get('weight',slot),speed:get('speed',slot)});
            }
            const x=s.map[1].p.x,playing=!!call('get_isPlaying');
            let err=Math.abs(x-reference.x);
            let match=playing===reference.playing&&actual.length===reference.active.length;
            for(const target of reference.active){
                const found=actual.find(slot=>slot.clip===target.clip&&slot.queued===target.queued);
                if(!found){match=false;continue}
                for(const key of ['time','weight','speed'])err=Math.max(err,Math.abs(target[key]-found[key]));
            }
            assert(Number.isFinite(err));
            maxError=Math.max(maxError,err);
            if(!match||err>1e-5)errors.push({label,index,reference,x,playing,actual});
            count++;
        }
    }
    assert.equal(count,654);
    assert.equal(errors.length,0,JSON.stringify({maxError,count:errors.length,first:errors.slice(0,2)}));
    return {unity,runs:runs.length,frames:count,maxError};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const file=process.argv[2]||'Playground/Builds/Captures/animation-clocks.json';
    console.log(compareClocks(JSON.parse(readFileSync(file,'utf8'))));
}
