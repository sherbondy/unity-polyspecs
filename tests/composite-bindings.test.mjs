import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyCompositeBindings} from '../tools/composite-bindings.mjs';

const system='InputSystem.InputSystem',action='InputSystem.InputAction';
const composite='InputSystem.InputBindingComposite',ctx=composite+'Context';
function rig(){
    const type='Game.AnalogComposite',one='System.Single';
    const binder={value:one,size:4,name:'AnalogComposite',ctor:0,read:1,FinishSetup:2,EvaluateMagnitude:3,
        parameters:{factor:['factor',one]},parts:{power:['power','Axis'],missing:['missing','Button']}};
    const plans=[];
    const program=[
        (_,[x])=>{x.factor=3},
        (s,[x,r])=>{
            const source=s.ref([null],0);
            const value=s.actions.call(ctx,'ReadValue',s.get(r),[x.power,source],{value:one,source:true});
            x.source=s.get(source);
            return value*x.factor;
        },
        (s,[x,r])=>{
            const parts=s.actions.call(ctx,'get_controls',s.get(r),[]);
            plans.push({x,r,parts});
        },
        (s,[x,r])=>s.actions.call(ctx,'EvaluateMagnitude',s.get(r),[x.power])
    ];
    const input=['analog','AltDriver(factor=2)'].map((name,i)=>({
        type:'action',name:'Drive'+i,kind:0,bindings:[
            {composite:name},{part:'Power',path:'<Gamepad>/leftTrigger',processors:'invert'},
            {part:'power',path:'<Gamepad>/rightTrigger',processors:'invert'}]}));
    const s=polyScene({v:1,input,inputComposites:true,inputProcessors:true,bindingDetails:true,valueContracts:true,nodes:[],
        types:{$composites:{[type]:binder}}},program);
    const call=(...args)=>s.actions.call(...args);
    call(system,'RegisterBindingComposite',null,[null],type);
    call(system,'RegisterBindingComposite',null,[type,'AltDriver']);
    const a=s.actions.at(0),b=s.actions.at(1);
    const act=(name,x=a)=>call(action,name,x,[]);
    const step=(leftTrigger,rightTrigger)=>{s.actions.setGamepad({leftTrigger,rightTrigger});s.tick(.02)};
    s.actions.setGamepad({});
    act('Enable');act('Enable',b);
    return {s,call,act,step,plans,a,b};
}

test('A composite resolves control layouts and keeps part numbers and gain local to each binding',()=>{
    const {call,step,plans,act,a,b}=rig();
    assert.equal(call(system,'TryGetBindingComposite',null,['AltDRIVER']),'Game.AnalogComposite');
    assert.equal(call(composite,'GetExpectedControlLayoutName',null,['analog','POWER']),'Axis');
    assert.equal(call(composite,'GetExpectedControlLayoutName',null,['1DAxis','Positive']),'Axis');
    assert.equal(call(composite,'GetExpectedControlLayoutName',null,['analog','constructor']),null);
    step(.25,.75);
    assert.equal(plans.length,2);
    assert.notEqual(plans[0].x,plans[1].x);
    for(const {x,parts} of plans){
        assert.equal(parts.length,2);
        assert.equal(parts[0].part,1);
        assert.equal(parts[1].part,1);
        assert.equal(x.source,parts[0].control);
    }
    assert.equal(act('ReadValue',a),-.75);
    assert.equal(act('ReadValue',b),-.5);
    step(1,.25);
    assert.equal(plans[0].x.source,plans[0].parts[1].control);
    step(.5,.5);
    assert.equal(plans[0].x.source,plans[0].parts[0].control);
    act('Disable',a);
    assert.equal(act('ReadValueAsObject',a),null);
    assert.equal(act('ReadValueAsObject',b).value,-1);
    assert.equal(act('get_activeValueType',b),'System.Single');
});
test('Boxed reads rank input magnitude before part processing while typed reads use the value comparer',()=>{
    const {s,call,step,plans}=rig();
    step(.25,.75);
    const [{r,x}]=plans;
    const get=(name,part=x.power)=>call(ctx,name,s.get(r),[part]);
    assert.equal(get('EvaluateMagnitude'),.75);
    assert.equal(get('ReadValueAsObject').value,-.75);
    assert.equal(get('ReadValueAsButton'),0);
    step(.875,.625);
    assert.equal(get('ReadValueAsButton'),1);
    assert.equal(get('ReadValueAsObject',0),null);
    assert.equal(get('EvaluateMagnitude',0),-3.4028234663852886e38);
    assert.equal(get('GetPressTime',0),-1);
    assert(get('GetPressTime')>0);
    step(0,0);
    assert.equal(get('GetPressTime'),-1);
    assert.throws(()=>call(ctx,'ReadValue',s.get(r),[1],{value:'Vector2'}));
});
test('Dynamic press, release, performed and completed edges use the action update and expire',()=>{
    const {step,act}=rig();
    const query=()=>['Pressed','Released','Performed','Completed'].map(key=>{
        const tick=act('Was'+key+'ThisDynamicUpdate');
        assert.equal(tick,act('Was'+key+'ThisFrame'));
        return tick;
    });
    step(.75,1);
    assert.deepEqual(query(),[1,0,1,0]);
    step(.75,1);
    assert.deepEqual(query(),[0,0,0,0]);
    step(0,0);
    assert.deepEqual(query(),[0,1,0,0]);
    step(0,0);
    assert.deepEqual(query(),[0,0,0,0]);
});

test('Signed composite code matches every Unity chord and the release after retuning',()=>{
    const proof=JSON.parse(readFileSync(new URL('../Validation/simulator/compositebindings.json',import.meta.url)));
    assert.match(proof.unity,/^6000\.7\./);
    assert.equal(verifyCompositeBindings(proof),0);
    const values=Buffer.from(proof.comparison.simulator,'base64');
    values.writeFloatLE(7,9*4);
    proof.comparison.simulator=values.toString('base64');
    assert.throws(()=>verifyCompositeBindings(proof));
});
