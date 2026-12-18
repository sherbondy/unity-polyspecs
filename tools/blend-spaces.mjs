import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {polyScene} from './runtime.mjs';

// Use public Animator inputs and outputs on a constant-position test rig.
// Each clip moves one transform to its index + 1, matching BlendSpaceChecks.
export function blendRig({type,points,neighbors,normalize=false,rest=0,durations}){
    const motion={type,x:'X',y:'Y',neighbors,normalize,children:points.map((point,i)=>({
        point,speed:1,offset:0,motion:i,direct:i?'Y':'X'
    }))};
    const state={name:'Move',full:'Base Layer.Move',motion,speed:1,weight:1,write:true,transitions:[]};
    const animator={play:true,parameters:['X','Y'].map((name,i)=>({name,type:'Float',hash:i+11,value:0})),
        clips:points.map((_,i)=>({name:String(i),time:durations?.[i]||1,loop:true,
            tracks:[{id:2,key:'p.x',values:[i+1]}]})),
        layers:[{name:'Base Layer',initial:0,weight:1,any:[],states:[state]}]};
    const s=polyScene({v:1,animation:true,blendSpaces:true,nodes:[
        {id:3,name:'Pool'},
        {id:1,parent:3,name:'Player',animator},
        {id:2,parent:1,name:'Node',p:[rest,0,0]}
    ]},[]);
    const player=s.map[1].animator;
    const call=(name,...args)=>s.call('Animator',name,player,args);
    const pose=()=>s.map[2].p.x;
    const read=(x,y,dt=0)=>{
        call('SetFloat','X',x);
        call('SetFloat','Y',y);
        call('Update',dt);
        const weights=points.map(()=>0);
        for(const slot of call('GetCurrentAnimatorClipInfo',0))weights[Number(slot.clip.name)]+=slot.weight;
        return [pose(),...weights];
    };
    return {read,call,s,player,pose};
}

export function compareBlendSpaces(log,tolerance=1e-5){
    const [unity,...lines]=log.trim().split(/\r?\n/);
    assert.match(unity,/^6000\.7\./);
    const summary={unity,trees:0,positions:0,weights:0,maxWeight:0,maxPose:0,failures:0};
    const failures=[];
    let rig,count,header,index;
    for(const line of lines){
        if(line.startsWith('{')){
            if(rig)assert.equal(index,400+count);
            header=JSON.parse(line);
            count=header.points.length;
            assert(count>0&&count<=8);
            if(header.neighbors){
                assert.equal(header.neighbors.length,count);
                for(const row of header.neighbors)
                    assert(row.every(i=>Number.isInteger(i)&&i>=0&&i<count));
            }
            rig=blendRig(header);
            index=0;
            summary.trees++;
            continue;
        }
        const [x,y,...expected]=line.split(' ').map(Number);
        assert.equal(expected.length,count+1);
        assert([x,y,...expected].every(Number.isFinite));
        const values=rig.read(x,y);
        const delta=expected.map((q,i)=>Math.abs(q-values[i]));
        const pose=delta[0],weight=Math.max(...delta.slice(1));
        assert(Number.isFinite(pose)&&Number.isFinite(weight));
        index++;summary.positions++;summary.weights+=count;
        summary.maxPose=Math.max(summary.maxPose,pose);
        summary.maxWeight=Math.max(summary.maxWeight,weight);
        if(pose>tolerance||weight>tolerance){
            summary.failures++;
            if(failures.length<4)failures.push({tree:summary.trees-1,type:header.type,x,y,expected,values});
        }
    }
    assert.equal(index,400+count);
    assert.equal(summary.trees,107);
    assert.equal(summary.positions,43145);
    assert.equal(summary.weights,139333);
    assert.equal(summary.failures,0,JSON.stringify({summary,failures}));
    return summary;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const path=process.argv[2]||'Playground/Builds/Captures/blend-spaces.log';
    console.log(compareBlendSpaces(readFileSync(path,'utf8')));
}
