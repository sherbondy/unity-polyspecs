import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function controller(interrupt,ordered=true,lower=false,any=false){
    const clips=['Run','Strike','Defend','Parry','Stun'].map((name,k)=>({
        name,time:1,events:[],tracks:[{path:'',key:'p.x',values:[k*4,k*4+1]}]
    }));
    const states=clips.map(({name},i)=>({name,full:'Fight.'+name,motion:i,speed:1,write:true,transitions:[]}));
    const edge=(to,key)=>({name:key,to,exit:-1,duration:.5,offset:0,fixed:true,conditions:[[key,'If',0]]});
    const start={...edge(1,'Attack'),interrupt,ordered};
    const guard=edge(2,'Cover'),counter=edge(3,'Counter'),hit=edge(4,'Hit');
    states[0].transitions=lower?[start,guard]:[guard,start];
    states[1].transitions=[counter];
    const parameters=['Attack','Cover','Counter','Hit'].map(name=>({name,type:'Trigger',value:0}));
    const layer={name:'Fight',initial:0,weight:1,states,any:any?[hit]:[]};
    const s=polyScene({v:1,nodes:[{id:1,animator:{clips,parameters,layers:[layer]}}],animation:true},[]);
    const api=(k,...args)=>s.call('Animator',k,s.map[1].animator,args);
    const set=key=>api('SetTrigger',key);
    const advance=t=>api('Update',t);
    const next=()=>states.find(k=>api('StringToHash',k.name)===api('GetNextAnimatorStateInfo',0).shortNameHash)?.name;
    const x=()=>s.map[1].p.x;
    set('Attack');advance(.0625);advance(.125);
    assert.equal(next(),'Strike');
    return {s,api,set,advance,next,x,guard,counter,start,hit,states};
}

test('The interruption queue controls priority, ordered cutoffs and eligible destinations',()=>{
    for(const [mode,ordered,lower,name] of [
        ['None',true,false,'Strike'],['Source',true,true,'Strike'],['Source',false,true,'Defend'],
        ['Source',true,false,'Defend'],['Destination',true,false,'Parry'],
        ['SourceThenDestination',false,false,'Defend'],['DestinationThenSource',false,false,'Parry']
    ]){
        const {set,next,advance}=controller(mode,ordered,lower);
        set('Cover');set('Counter');advance(.0625);
        assert.equal(next(),name,[mode,ordered,lower].join(' '));
    }
});

test('An edge with source None defers Any State and leaves its trigger pending',()=>{
    const {s,api,set,advance,next}=controller('None',true,false,true);
    set('Hit');advance(.0625);
    assert.equal(next(),'Strike');
    assert.equal(s.map[1].animator.parameters.Hit,1);
    advance(.3125);
    assert.equal(api('IsInTransition',0),0);
    advance(.0625);
    assert.equal(next(),'Stun');
    assert.equal(s.map[1].animator.parameters.Hit,0);
});

test('An interrupted layer fades from the previously evaluated pose without advancing the source clock',()=>{
    const {s,x,api,set,advance,next}=controller('Source',true,false,true);
    const shown=x();
    set('Cover');set('Hit');advance(.0625);
    assert.equal(x(),shown);
    const clock=api('GetCurrentAnimatorStateInfo',0).normalizedTime;
    assert.equal(api('GetCurrentAnimatorClipInfoCount',0),0);
    // On 6.7 an interrupted mixer can expose destination clips
    // even when the slot-count query reports zero.
    assert.equal(api('GetNextAnimatorClipInfoCount',0),0);
    assert.equal(api('GetNextAnimatorClipInfo',0).length,1);
    assert.equal(next(),'Stun');
    assert.ok(api('GetAnimatorTransitionInfo',0).anyState);
    const at=x();
    assert.ok(at>0&&at<4,'pose before the new blend '+at);
    advance(.125);
    assert.equal(api('GetCurrentAnimatorStateInfo',0).normalizedTime,clock);
    assert.ok(Math.abs(x()-(at*.75+16.125*.25))<.00001,'the old state must not keep moving');
    advance(.375);
    assert.equal(api('IsInTransition',0),0);
    assert.ok(Math.abs(x()-16.5)<.0001);
    assert.ok(!s.map[1].animator.layers[0].blend);
});

test('Interrupted transitions consume only winning triggers and preserve the selected edge duration',()=>{
    const {s,set,advance,next,counter,api}=controller('DestinationThenSource',false,true);
    counter.duration=.25;counter.offset=.25;counter.exit=.1875;
    set('Cover');set('Counter');advance(.125);
    assert.equal(next(),'Parry');
    const fade=api('GetAnimatorTransitionInfo',0);
    assert.equal(fade.duration,.25);
    assert.equal(fade.normalizedTime,.25);
    assert.equal(api('GetNextAnimatorStateInfo',0).normalizedTime,.3125);
    assert.equal(s.map[1].animator.parameters.Cover,1);
    assert.equal(s.map[1].animator.parameters.Counter,0);
});
