import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyInteractionQueue} from '../tools/interaction-queue.mjs';

const action='InputSystem.InputAction',system='InputSystem.InputSystem';
const context='InputSystem.InputInteractionContext';
function make(events){
    const type='Game.HoverInteraction',name='HoverInteraction';
    const record={name,ctor:0,process:1,reset:2,parameters:{delay:['delay','System.Single']}};
    const program=[
        (_,[x])=>{x.delay=.035},
        (s,[x,target])=>{
            const at=s.get(target);
            const call=(name,...args)=>s.actions.call(context,name,at,args);
            const active=call('ControlIsActuated',.4);
            if(call('get_timerHasExpired')){
                events.push(['expiry',x.delay,call('get_startTime'),call('get_time')]);
                call('PerformedAndStayPerformed');
            }else if(call('get_isWaiting')&&active){
                call('Started');
                call('SetTimeout',x.delay);
            }else if(!active)call('Canceled');
        },
        (_,[x])=>{x.resets=(x.resets||0)+1}
    ];
    const input=[{name:'test',type:'action',kind:1,
        bindings:[{path:'<Gamepad>/rightTrigger',interaction:'hover(delay=.041)'}]}];
    const s=polyScene({v:1,input,inputProcessors:true,inputInteractions:true,valueContracts:true,
        nodes:[],types:{$interactions:{[type]:record}}},program);
    const a=s.actions.at(0);
    const op=(key,...args)=>s.actions.call(action,key,a,args);
    const sys=(key,...args)=>s.actions.call(system,key,null,args);
    const step=(rightTrigger,dt=.02)=>{s.actions.setGamepad({rightTrigger});s.tick(dt)};
    sys('RegisterInteraction',type);
    for(const key of ['started','performed','canceled'])a[key]={$nativeDelegate:ctx=>{
        events.push([key,ctx.interaction,ctx.value,ctx.duration]);
    }};
    op('Enable');
    return {s,a,op,sys,step,type};
}
test('Interaction state, timeout and callback identity are kept across updates',()=>{
    const events=[],{op,step,type,sys}=make(events);
    assert.equal(sys('TryGetInteraction','HOVER'),type);
    step(0);step(.5);
    const owner=events[0][1];
    assert.equal(owner.$type,type);
    assert.equal(events[0][2],.5);
    step(.75);
    assert(Math.abs(op('GetTimeoutCompletionPercentage')-.02/.041)<1e-5);
    step(.75);
    assert.equal(events.length,1);
    step(.75);
    assert.equal(op('GetTimeoutCompletionPercentage'),1);
    step(0);
    assert.deepEqual(events.map(e=>e[0]),['started','expiry','performed','canceled']);
    assert.equal(events[2][1],owner);
    assert.equal(events[3][1],owner);
    assert.equal(events[3][2],0);
    assert.equal(owner.resets,1);
    assert.equal(op('GetTimeoutCompletionPercentage'),0);
});
test('Disabling an action cancels once and prevents stale timers after re-enable',()=>{
    const events=[],{op,step,sys}=make(events);
    assert.throws(()=>sys('TryGetInteraction',''));
    assert.throws(()=>sys('RegisterInteraction',null));
    step(0);step(1);
    op('Disable');op('Disable');
    step(0,.1);
    op('Enable');
    step(0,.1);
    assert.deepEqual(events.map(e=>e[0]),['started','canceled']);
    assert.equal(events[0][1],events[1][1]);
    assert.equal(events[0][1].resets,1);
    assert.equal(op('get_phase'),1);
});
test('Signed mixed interaction chain matches the Unity timer, phase and callback trace',()=>{
    const proof=JSON.parse(readFileSync(new URL('../Validation/simulator/interactionqueue.json',import.meta.url)));
    assert.match(proof.unity,/^6000\.7\./);
    assert(verifyInteractionQueue(proof)<.00001);
    const values=Buffer.from(proof.comparison.simulator,'base64');
    values.writeFloatLE(0,(9*144+90)*4);
    proof.comparison.simulator=values.toString('base64');
    assert.throws(()=>verifyInteractionQueue(proof));
});
