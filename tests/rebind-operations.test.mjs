import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function setup(){
    const defs=['a','b','q'].map((name,i)=>({type:'action',name,kind:1,
        bindings:[{path:'<Keyboard>/'+name,action:name,groups:i===1?'B':'A',id:'08737320-d510-4e06-bead-aaa58b992f0'+i}]}));
    const s=polyScene({v:1,nodes:[],rebind:true,bindingDetails:true,input:defs,guids:true,valueContracts:true},[]);
    const [a,b,q]=defs.map((_,i)=>s.actions.at(i));
    const ext='InputSystem.InputActionRebindingExtensions';
    const call=(t,n,x,...args)=>s.actions.call('InputSystem.'+t,n,x,args);
    const op=(v,n,...args)=>s.actions.call(ext+'+RebindingOperation',n,v,args);
    const bind=(x=a,index=0)=>s.actions.call(ext,'PerformInteractiveRebinding',null,[x,index]);
    const enable=x=>call('InputAction','Enable',x);
    const delegate=fn=>({$nativeDelegate:fn});
    const keys=(...keys)=>{s.actions.setKeys(keys);s.tick(.02)};
    const key=k=>call('InputSystem','FindControl',null,'<Keyboard>/'+k);
    keys();
    return {s,a,b,q,op,call,bind,enable,delegate,keys,key};
}

for(const mode of ['state','callbacks','pass'])test('Consuming a matching key in '+mode+' mode separates device state from action events',()=>{
    const {a,q,bind,op,call,enable,keys,key,delegate}=setup();
    let fires=0;
    q.performed=delegate(()=>fires++);
    enable(q);
    const capture=bind(),device=key('q');
    op(capture,'WithMatchingEventsBeingSuppressed',mode!=='pass');
    op(capture,'WithActionEventNotificationsBeingSuppressed',mode==='callbacks');
    op(capture,'OnComplete',delegate(()=>enable(a)));
    op(capture,'Start');
    keys('q');
    assert.equal(call('InputControl','ReadValue',device),mode==='state'?0:1);
    assert.equal(fires,mode==='pass'?1:0);
    for(let i=0;i<4;i++)keys('q');
    assert.equal(capture.completed,true);
    assert.equal(a.bindings[0].path,'<Keyboard>/q');
    assert.equal(a.pressed,false);
    keys();keys('q');
    assert.equal(fires,mode==='pass'?2:1);
    assert.equal(a.pressed,true);
});
test('Selection can be ranked, removed, redirected and applied without an action',()=>{
    const {op,call,delegate,keys,key}=setup();
    const capture=op(null,'.ctor'),events=[],pending=[];
    let expired;
    const event=(x,name)=>call('LowLevel.InputEventPtr',name,x);
    op(capture,'OnApplyBinding',delegate((v,path)=>events.push(['apply',path])));
    op(capture,'OnComplete',delegate(v=>events.push(['complete',op(v,'get_selectedControl').name])));
    op(capture,'OnGeneratePath',delegate(c=>'<Custom>/'+c.name));
    op(capture,'OnComputeScore',delegate((c,e)=>{
        assert.equal(event(e,'get_valid'),1);
        assert.ok(event(e,'get_id')>0);
        assert.equal(event(e,'get_deviceId'),call('InputDevice','get_deviceId',call('InputControl','get_device',c)));
        expired=e;
        return c.name==='q'?4:1;
    }));
    op(capture,'OnPotentialMatch',delegate(v=>pending.push(op(v,'get_selectedControl').name)));
    op(capture,'Start');
    keys('a','q');
    assert.equal(event(expired,'get_valid'),0);
    assert.deepEqual(pending,['q']);
    assert.deepEqual(Array.from(op(capture,'get_scores')),[4,1]);
    assert.deepEqual(Array.from(op(capture,'get_magnitudes')),[1,1]);
    assert.equal(op(capture,'get_candidates').$controls[0],key('q'));
    op(capture,'AddCandidate',key('b'),3,.25);
    assert.deepEqual(Array.from(op(capture,'get_scores')),[4,3,1]);
    op(capture,'RemoveCandidate',key('q'));
    assert.equal(op(capture,'get_selectedControl'),key('b'));
    op(capture,'Complete');
    assert.deepEqual(events,[['apply','<Custom>/b'],['complete','b']]);
    assert.equal(op(capture,'get_selectedControl'),null);
    assert.equal(op(capture,'get_startTime'),-1);
    assert.equal(op(capture,'get_completed'),1);
    op(capture,'Reset');
    assert.equal(op(capture,'get_completed'),0);
});
test('Only matching groups change, raw paths are explicit, adding a binding works on an empty action',()=>{
    const {a,b,op,bind,keys,call}=setup();
    a.bindings.push({...b.bindings[0],action:'a'});
    const change=bind(a,-1);
    op(change,'WithBindingGroup','B');
    op(change,'Start');
    assert.throws(()=>op(change,'WithTimeout',1),e=>e.$type==='System.InvalidOperationException');
    keys('q');for(let i=0;i<4;i++)keys('q');
    assert.equal(a.bindings[0].path,'<Keyboard>/a');
    assert.equal(a.bindings[1].path,'<Keyboard>/q');
    const created=call('InputAction','.ctor',null,'new',1);
    keys();
    const add=op(null,'.ctor');
    op(add,'WithAction',created);
    assert.throws(()=>op(add,'Start'),e=>e.$type==='System.InvalidOperationException');
    op(add,'WithRebindAddingNewBinding','Aux');
    op(add,'WithoutGeneralizingPathOfSelectedControl');
    op(add,'Start');keys('b');
    assert.equal(created.bindings[0].path,'/Keyboard/b');
    assert.equal(created.bindings[0].groups,'Aux');
    keys();call('InputAction','Enable',created);keys('b');
    assert.equal(created.pressed,true);
});

test('Targeting an axis part accepts analog values and keys only from its configured device groups',()=>{
    const input=[
        {type:'asset',name:'Flight',maps:[1],schemes:[
            {name:'Standard',bindingGroup:'Desktop',requirements:[{controlPath:'<Keyboard>'},{controlPath:'<Mouse>',isOptional:true}]},
            {name:'Pilot',bindingGroup:'Pilot',requirements:[{controlPath:'<Gamepad>'}]}]},
        {type:'map',name:'Pilot',actions:[2]},
        {type:'action',map:1,name:'Move',kind:0,expected:'Vector2',bindings:[
            {composite:'2DVector(mode=0)',action:'Move'},
            {part:'up',name:'up',action:'Move',path:'<Keyboard>/w',groups:'Ignored;desktop'},
            {part:'down',name:'down',action:'Move',path:'<Gamepad>/leftTrigger',groups:'pILOT'}
        ]}
    ];
    const s=polyScene({v:1,nodes:[],rebind:true,bindingDetails:true,input,guids:true,valueContracts:true},[]);
    const ext='InputSystem.InputActionRebindingExtensions',op=ext+'+RebindingOperation';
    const a=s.actions.at(2);
    const call=(type,name,x,...args)=>s.actions.call(type,name,x,args);
    const key=(name,pad)=>{s.actions.setKeys(name?[name]:[]);s.actions.setGamepad(pad||{});for(let i=0;i<5;i++)s.tick(.02)};
    key();
    const first=call(ext,'PerformInteractiveRebinding',null,a,1);
    assert.equal(call(op,'get_expectedControlType',first),'Axis');
    call(op,'Start',first);
    key('',{leftShoulder:true});
    assert.equal(first.started,true);
    assert.equal(first.selectedControl,null);
    key('i');
    assert.equal(first.completed,true);
    assert.equal(a.bindings[1].path,'<Keyboard>/i');
    key();
    const second=call(op,'.ctor',null);
    call(op,'WithAction',second,a);
    call(op,'WithTargetBinding',second,2);
    assert.equal(call(op,'get_expectedControlType',second),'Axis');
    call(op,'Start',second);
    key('k');
    assert.equal(second.selectedControl,null);
    key('',{rightTrigger:.75});
    assert.equal(second.completed,true);
    assert.equal(a.bindings[2].path,'<Gamepad>/rightTrigger');
    const layout=(...args)=>call('InputSystem.InputBindingComposite','GetExpectedControlLayoutName',null,...args);
    assert.equal(layout('3DVector','forward'),'Axis');
    assert.equal(layout('Axis','negative'),'Axis');
    assert.equal(layout('Dpad','Down'),'Axis');
    assert.equal(layout('OneModifier','Modifier'),'Button');
    assert.equal(layout('TwoModifiers','Binding'),null);
    assert.equal(layout('Unknown','up'),null);
    assert.throws(()=>layout(null,'up'));
});
