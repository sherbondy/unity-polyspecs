import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// A root listener, a child machine, two states and an explicitly shared
// listener. Two animators exercise the same serialized controller.
function rig({enter,unhandled,cycle=false}={}){
    const log=[];
    const paths=['OnStateEnter','OnStateUpdate','OnStateExit','OnStateMove','OnStateMachineEnter','OnStateMachineExit'];
    const stamp={$state:{}};
    const code=paths.map((phase,i)=>{
        stamp['$'+phase]=i;
        stamp.$state[phase]=false;
        return (engine,[item,animator,info,index])=>{
            log.push(item.mark+'EUXMAB'[i]);
            if(!i){
                item.count++;
                enter?.(engine,item,animator,info,index);
            }
        };
    });
    const template=mark=>({type:'Stamp',fields:{mark,count:0}});
    const edge={enter:1,conditions:[['Go','If',0]],name:'',exit:-1,fixed:true,duration:.12,offset:0};
    const config={enabled:true,parameters:[{name:'Go',hash:602716148,type:'Trigger',value:0}],
        clips:[{name:'Motion',time:1,tracks:[],events:[]}],layers:[{
            name:'Base',initial:0,weight:1,any:[],
            branches:[{name:'Base',parent:-1,initial:0,handlers:[0]},
                {name:'Base.Run',parent:0,initial:1,handlers:[1],entry:cycle?[{conditions:[],enter:1}]:[]}],
            states:[
                {name:'Idle',full:'Base.Idle',speed:1,motion:0,branch:0,handlers:[2,4],transitions:[edge]},
                {name:'Fast',full:'Base.Run.Fast',speed:1,motion:0,branch:1,handlers:[3],transitions:[]}
            ]
        }]};
    const doc={v:1,animation:true,types:{Stamp:stamp},assets:[template('S')],
        stateBehaviours:[...['R','N','I','F'].map(template),{type:'Stamp',shared:{$asset:0}}],
        nodes:[{id:1,animator:config},{id:2,animator:config}]};
    const s=polyScene(doc,code,{unhandled});
    const call=(name,args=[],generic,id=1)=>s.call('Animator',name,s.map[id].animator,args,generic);
    const hash=str=>call('StringToHash',[str]);
    const take=()=>log.splice(0).join('');
    const step=(dt=.07)=>{call('Update',[dt]);return take()};
    return {s,call,hash,take,step};
}

test('State behaviour lookup includes inherited callbacks and isolates all except shared assets',()=>{
    const {call,hash,step}=rig();
    const x=call('GetBehaviours',[],'Stamp'),y=call('GetBehaviours',[],'Stamp',2);
    assert.equal(x.map(v=>v.mark).join(''),'RNISF');
    assert.equal(x[0],call('GetBehaviour',[],'Stamp'));
    assert.equal(x[3],y[3]);
    assert.notEqual(x[2],y[2]);
    const ids=str=>call('GetBehaviours',[hash(str),0]).map(v=>v.mark).join('');
    assert.equal(ids('Idle'),'');
    assert.equal(ids('Base.Idle'),'RIS');
    assert.equal(ids('Base.Run.Fast'),'RNF');
    assert.equal(ids('Base.Run'),'N');
    assert.equal(step(),'REIESERMIMSM');
    assert.equal(x[2].count,1);
    assert.equal(y[2].count,0);
    assert.equal(y[3].count,1);
});

test('Transition entry, source, target, exit and movement phases follow the Unity evaluation order',()=>{
    const {call,hash,step}=rig();
    step();
    call('SetTrigger',['Go']);
    assert.equal(step(),'NARUIUSURENEFERMIMSMRMNMFM');
    assert.equal(step(),'RUIUSURUNUFURMIMSMRMNMFM');
    assert.equal(step(),'RXIXSXRUNUFURMIMSMRMNMFM');
    assert.equal(call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Run.Fast'));
    call('Play',['Base.Idle',0,0]);
    assert.equal(call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Run.Fast'));
    step();
    assert.equal(call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Idle'));
});

test('A reentrant Play request applies at the next evaluation, and cyclic entry edges terminate',()=>{
    const {call,hash,step}=rig({enter:(s,item,a)=>{
        if(item.mark==='I')s.call('Animator','Play',a,['Base.Run.Fast',0,.25]);
    }});
    step();
    assert.equal(call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Idle'));
    step();
    assert.equal(call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Run.Fast'));
    const loop=rig({cycle:true});
    loop.step();
    loop.call('SetTrigger',['Go']);
    assert.equal(loop.step(),'RUIUSURMIMSM');
    assert.equal(loop.call('GetCurrentAnimatorStateInfo',[0]).fullPathHash,hash('Base.Idle'));
});

test('A throwing game callback is reported by phase and sibling behaviours still run',()=>{
    const errors=[];
    const enter=(s,item)=>{if(item.mark==='I')s.nullCall()};
    const {step}=rig({enter,unhandled:r=>errors.push(r)});
    assert.equal(step(),'REIESERMIMSM');
    assert.deepEqual(errors.map(e=>[e.phase,e.type]),[['OnStateEnter','System.NullReferenceException']]);
    assert.throws(()=>rig({enter}).step(),/Null reference/);
    assert.throws(()=>rig({enter(){throw Error('runtime')},unhandled(){}}).step(),/runtime/);
});
