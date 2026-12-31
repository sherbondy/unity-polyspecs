import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

function replay(id,fixture,clock){
    const log=[];
    const {state:s,tick}=play('../Validation/Fixtures/'+id);
    const reference=JSON.parse(readFileSync('Validation/Fixtures/'+id+'/reference.json'));
    const source=readFileSync('Validation/Interop/'+fixture+'Trace.js','utf8');
    const run=runInNewContext(source+';polyExtension.beforeTick',{[id+'Reference']:reference,print:value=>log.push(value)});
    for(let i=0;i<180;i++){
        run(s);
        tick(1,1/clock[i%clock.length]);
    }
    return log;
}
test('The exported C# component matches Unity labels, masks, IDs, callback sequences, exclusions and timeout',()=>{
    for(const clock of [[30],[60],[120],[30,120,55,72,15]]){
        const log=replay('remap','Remap',clock);
        assert.deepEqual(log,['[PolySpecs] 45 binding checks, 28 labels and 4 operations PASS']);
    }
});

const action='InputSystem.InputAction';
const binding='InputSystem.InputBinding';
const system='InputSystem.InputSystem';
const rebind='InputSystem.InputActionRebindingExtensions';
const operation=rebind+'+RebindingOperation';
const space='<Keyboard>/space',q='<Keyboard>/q',gamepad='<Gamepad>/buttonSouth';
const pinch='<HandInteraction>{RightHand}/pinchTouched';
function setup(paths=[space,gamepad],project=true){
    const id=n=>'95ab62e4-d630-4765-9b5f-'+String(n).padStart(12,'0');
    const input=[
        {type:'asset',name:'Profile',maps:[1]},
        {type:'map',guid:id(101),name:'Player',actions:[2,3]},
        {type:'action',map:1,guid:id(102),name:'Jump',kind:1,expected:'Button',bindings:paths.map((path,i)=>({
            id:id(i+1),path,action:'Jump',groups:path===gamepad?'Pad':'Desktop;Default'}))},
        {type:'action',map:1,guid:id(103),name:'Alternate',kind:1,expected:'Button',bindings:[{path:q,action:'Alternate',id:id(80)}]}];
    const doc={v:1,camera:1,input,guids:true,bindingDetails:true,rebind:true,xr:{hands:true},
        projectActions:project?0:-1,nodes:[{id:1,camera:true}]};
    const s=polyScene(doc,[]),io=s.actions;
    const tick=(n=1,dt=1/60)=>{for(let i=0;i<n;i++)s.tick(dt)};
    const keys=(...keys)=>{io.setKeys(keys);tick()};
    const call=(type,name,x,...args)=>io.call(type,name,x,args);
    const bind=(name,...args)=>call(rebind,name,null,...args);
    const asset=io.at(0),map=io.at(1),jump=io.at(2),other=io.at(3);
    const change=(name,...args)=>call(action,name,jump,...args);
    const op=(op,name,...args)=>call(operation,name,op,...args);
    return {s,io,tick,keys,asset,map,jump,other,call,bind,change,op};
}

test('Project actions share one graph inside each scene and isolate edits from the export and other games',()=>{
    const {io,s,asset,jump,other,map,change,bind,call}=setup();
    assert.equal(call(system,'get_actions',null),asset);
    assert.equal(call('InputSystem.InputActionAsset','FindAction',asset,'Player/Jump'),jump);
    assert.equal(call(system,'ListEnabledActions',null).length,2);
    assert.equal(call('InputSystem.InputActionMap','get_asset',map),asset);
    const b=change('get_bindings')[0];
    b.overridePath=q;
    assert.equal(change('get_bindings')[0].overridePath,null);
    bind('ApplyBindingOverride',jump,0,q);
    assert.equal(change('get_bindings')[0].path,space);
    assert.equal(change('get_bindings')[0].overridePath,q);
    assert.equal(s.doc.input[2].bindings[0].path,space);
    assert.equal(setup().jump.bindings[0].path,space);
    change('Disable');
    assert.equal(call(system,'ListEnabledActions',null)[0],other);
    assert.equal(io.at(-1),null);
    assert.equal(setup([space],false).call(system,'get_actions',null),null);
});

test('Desktop and pad overrides can be saved independently, loaded by ID, merged and removed atomically',()=>{
    const {bind,call,asset,jump,other,change}=setup();
    const mask=call(binding,'MaskByGroup',null,'desktop');
    assert.equal(bind('GetBindingIndex',jump,mask),0);
    bind('ApplyBindingOverride',jump,'<Keyboard>/enter','Default',space);
    const saved=bind('SaveBindingOverridesAsJson',asset);
    const row=JSON.parse(saved).bindings[0];
    assert.equal(row.action,'Player/Jump');
    assert.equal(row.interactions,'null');
    assert.equal(row.processors,'null');
    bind('ApplyBindingOverride',jump,1,{overridePath:'',overrideProcessors:'scale(factor=2)'});
    bind('ApplyBindingOverride',other,0,'<Keyboard>/tab');
    bind('LoadBindingOverridesFromJson',asset,saved,false);
    assert.equal(jump.bindings[1].path,'');
    assert.equal(other.bindings[0].path,'<Keyboard>/tab');
    const before=bind('SaveBindingOverridesAsJson',asset);
    assert.throws(()=>bind('LoadBindingOverridesFromJson',asset,'{'),/malformed/);
    assert.throws(()=>bind('LoadBindingOverridesFromJson',asset,JSON.stringify({bindings:[{...row,path:42}]})),/invalid override/);
    assert.throws(()=>bind('ApplyBindingOverride',jump,90,'bad'),/range/);
    assert.equal(bind('SaveBindingOverridesAsJson',asset),before);
    bind('LoadBindingOverridesFromJson',asset,saved,true);
    assert.equal(change('get_bindings')[1].overrideProcessors,null);
    assert.equal(jump.bindings[1].path,gamepad);
    assert.equal(other.bindings[0].path,q);
    bind('RemoveAllBindingOverrides',jump);
    assert.equal(bind('SaveBindingOverridesAsJson',asset),'');
    assert.equal(jump.bindings[0].path,space);
});

test('Rebinding consumes the selecting key through release without freezing an unrelated binding',()=>{
    const {op,bind,call,keys,change,other,io,jump,tick}=setup();
    keys('q');
    const key=call(system,'FindControl',null,q);
    const capture=bind('PerformInteractiveRebinding',jump,0);
    assert.throws(()=>op(capture,'Start'),/disable/);
    change('Disable');
    op(capture,'Start');
    tick(6);
    assert(capture.started,'an already held key cannot select itself');
    keys();keys('q');tick(7);
    assert(capture.completed);
    assert.equal(jump.bindings[0].path,q);
    assert.equal(capture.selectedControl,key);
    assert.equal(other.pressed,false);
    change('Enable');tick();
    assert(!jump.pressed);
    io.setGamepad({buttonSouth:true});tick();
    assert(jump.pressed);
    assert(!other.pressed);
    io.setGamepad(null);keys();keys('q');
    assert(jump.pressed&&other.pressed);
    op(capture,'Dispose');
    assert.throws(()=>op(capture,'Start'),/disposed/);
});

test('Button actions opt into checking already actuated controls on enable',()=>{
    const {jump,keys,change,tick,other}=setup([q]);
    change('Disable');keys('q');
    assert(other.pressed);
    change('Enable');tick();
    assert(!jump.pressed);
    change('Disable');change('set_wantsInitialStateCheck',true);
    change('Enable');tick();assert(jump.pressed);
    keys();assert(!jump.pressed);
    keys('q');assert(jump.pressed);
});

test('Hand-specific overrides are not bypassed by virtual gamepad or keyboard clicks',()=>{
    const {s,io,jump,tick,bind,change,op}=setup([space,gamepad]);
    const event=(slot,held,screenDirect=false)=>{
        s.spatial.update({slot,held,mode:1,x:.5,y:.5,screenDirect});
        tick();
    };
    tick();change('Disable');
    const capture=bind('PerformInteractiveRebinding',jump,0);
    op(capture,'Start');
    event(2,true,true);tick(4);assert(capture.started);
    event(2,false);event(2,true);tick(6);
    assert.equal(jump.bindings[0].path,pinch);
    change('Enable');tick();assert(!jump.pressed);
    event(2,false);event(1,true);assert(!jump.pressed);
    event(1,false);event(2,true,true);assert(!jump.pressed);
    event(2,false);event(2,true);assert(jump.pressed);
    assert.equal(jump.activeControl.path,pinch);
    s.spatial.update({slot:2,cancel:true});tick();assert(!jump.pressed);
    io.setGamepad({buttonSouth:true});tick();assert(jump.pressed);
    assert.equal(jump.activeControl.path,gamepad);
});

test('Explicit cancel paths, button Escape, timeouts and pause release operation ownership',()=>{
    const {s,bind,op,change,jump,keys,tick}=setup();
    change('Disable');keys();
    const capture=bind('PerformInteractiveRebinding',jump,0);
    op(capture,'Start');keys('escape');tick(7);
    assert(capture.completed);assert.equal(jump.bindings[0].path,'<Keyboard>/escape');
    op(capture,'WithCancelingThrough','<Keyboard>/escape');
    keys();op(capture,'Start');keys('escape');tick(7);
    assert(capture.canceled);
    keys();op(capture,'WithTimeout',.05);op(capture,'Start');tick(4);
    assert(capture.canceled);assert(!capture.completed);
    op(capture,'Start');s.pause(true);assert(capture.canceled);s.pause(false);
    assert.equal(jump.bindings[0].path,'<Keyboard>/escape');
});

test('Binding IDs can identify programmatically created controls in saved records',()=>{
    const {call,bind}=setup();
    const a=call(action,'.ctor',null,'Use',1,space);
    call('InputSystem.InputActionSetupExtensions','AddBinding',null,a,gamepad,null,null,'Other');
    const ids=call(action,'get_bindings',a).map(v=>v.id.id);
    assert.notEqual(ids[0],ids[1]);
    bind('ApplyBindingOverride',a,0,q);
    const json=bind('SaveBindingOverridesAsJson',a);
    assert.equal(JSON.parse(json).bindings[0].action,'');
    bind('RemoveAllBindingOverrides',a);
    bind('LoadBindingOverridesFromJson',a,json);
    assert.equal(a.bindings[0].path,q);assert.equal(a.bindings[1].path,gamepad);
});

test('The generated PlayerInput game reproduces root, child and map state for every Unity notification mode',()=>{
    for(const clock of [[24],[60],[120],[27,72,90,36]]){
        assert.deepEqual(replay('routes','Routes',clock),['[PolySpecs] PlayerInput 4 notification modes and 120 comparisons PASS']);
    }
});

test('The published C# picker saves, restores and cancels right-hand binding changes across frame rates',()=>{
    const source=readFileSync('Validation/Interop/PickerTrace.js','utf8');
    for(const clock of [[24],[60],[120],[25,60,40,90]]){
        const {state,tick}=play('../Validation/Fixtures/picker');
        const log=[];
        const beforeTick=runInNewContext(source+';polyExtension.beforeTick',{print:value=>log.push(value)});
        for(let i=0;i<180;i++){
            beforeTick(state,message=>state.spatial.update(message));
            tick(1,1/clock[i%clock.length]);
        }
        assert.deepEqual(log,['[PolySpecs] Guide picker, right pinch, save, restore, cancel and disable PASS']);
    }
});

test('Runtime action references follow Set, survive renames and release independently from the imported asset',()=>{
    const {s,asset,jump,other,call,tick}=setup();
    const type='InputSystem.InputActionReference',property='InputSystem.InputActionProperty';
    const created=call(type,'Create',null,jump);
    const fresh=s.call('ScriptableObject','CreateInstance',null,[],type);
    const linked=call(property,'.ctor',null,created);
    const direct=call(property,'.ctor',null,jump);
    assert.equal(call(type,'get_asset',created),asset);
    assert.equal(call(type,'op_Implicit',null,created),jump);
    assert.equal(call(type,'get_action',fresh),null);
    call(type,'Set',fresh,asset,'player','jump');
    assert.equal(call(type,'ToInputAction',fresh),jump);
    call(type,'Set',created,other);
    assert.equal(call(property,'get_action',linked),other);
    assert.equal(call(property,'get_action',direct),jump);
    other.name='Strike';
    assert.equal(call(type,'ToString',created),'Profile:Player/Strike');
    assert.throws(()=>call(type,'Set',created,asset,'Player','Absent'),/Missing/);
    assert.throws(()=>call(type,'Set',created,asset,'','Strike'),/Specify/);
    assert.throws(()=>call(type,'Set',created,{name:'Loose'}),/belong/);
    assert.equal(call(type,'get_action',created),other);
    call(type,'Set',created,null);
    assert.equal(call(property,'get_action',linked),null);
    assert.equal(call(type,'get_asset',created),null);
    for(const x of [created,fresh])s.call('Object','Destroy',null,[x]);
    tick();assert(created.$dead&&fresh.$dead);
    assert.equal(call(type,'op_Implicit',null,fresh),null);
    assert(!asset.$dead&&jump.enabled&&other.enabled);
    assert.throws(()=>s.call('Object','Destroy',null,[asset]),/bundled/);
});
