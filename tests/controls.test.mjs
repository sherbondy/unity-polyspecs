import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

const call=(s,type,name,x,...args)=>s.actions.call('InputSystem.'+type,name,x,args);
const control=(s,x,name='ReadValue')=>call(s,'InputControl',name,x);
const child=(s,x,name)=>call(s,'Controls.StickControl','get_'+name,x);

test('Raw Gamepad samples match Unity radial, axial, directional and magnitude readings',()=>{
    // Unity 6000.2.6f2 Play Mode, Input System 1.14.2. InputState.Change(GamepadState).
    // raw X,Y, processed X,Y, X and Y axis, up, down, left, right, raw X, raw right, magnitude
    const rows=[
        [.5,0,.46875,0,.46875,0,0,0,0,.46875,.5,.5,.46875],
        [.1,.1,.01451457,.01451457,0,0,0,0,0,0,.1,.1,.0205267],
        [.2,.6,.2005894,.6017683,.09375,.59375,.59375,0,0,.09375,.2,.2,.6343194],
        [1,1,.7071068,.7071068,1,1,1,0,0,1,1,1,1],
        [-.2,-.45,-.1865409,-.4197169,-.09375,-.40625,0,.40625,.09375,0,-.2,0,.4593036]
    ];
    const s=polyScene({v:1,nodes:[],input:[]},[]);
    const pads=()=>call(s,'Gamepad','get_all',null);
    assert.equal(pads().length,0);
    for(const [x,y,...expected] of rows){
        s.actions.setGamepad({leftStick:[x,y],rawSticks:true});s.tick(.016);
        const pad=call(s,'Gamepad','get_current',null);
        assert.equal(pads().length,1);
        assert.equal(pads()[0],pad);
        const stick=call(s,'Gamepad','get_leftStick',pad),value=control(s,stick);
        const sample=[value.x,value.y,...['x','y','up','down','left','right'].map(k=>control(s,child(s,stick,k))),
            control(s,child(s,stick,'x'),'ReadUnprocessedValue'),
            control(s,child(s,stick,'right'),'ReadUnprocessedValue'),control(s,stick,'EvaluateMagnitude')];
        sample.forEach((n,i)=>assert.ok(Math.abs(n-expected[i])<1e-6,[x,y,i,n,expected[i]].join(' ')));
    }
    s.actions.setGamepad(null);s.tick(.016);
    assert.equal(pads().length,0);
});

const make=(args={})=>polyScene({v:1,nodes:[],input:[],guids:true,setupActions:true,bindingDetails:true,
    actionJson:1,inputUsers:true,rebind:true,...args},[]);
const asset=(s,name,x,...args)=>call(s,'InputActionAsset',name,x,...args);
const read=(s,data)=>asset(s,'FromJson',null,typeof data==='string'?data:JSON.stringify(data));
const save=(s,x)=>asset(s,'ToJson',x);

test('Input System 6.7 preserves priority and writes the same bytes as Unity, even for zero priorities',()=>{
    const source=readFileSync('Validation/Fixtures/Rally.inputactions','utf8');
    // InputActionAsset.FromJson followed by ToJson on 6000.7.1f1, package 6.7.0.
    const sha=text=>createHash('sha256').update(text).digest('hex');
    const s=make({actionJson:2}),x=read(s,source),normal=save(s,x);
    assert.equal(normal.length,6277);
    assert.equal(sha(normal),'88798f79509bdfb3e94169d2257302c5a7c1c6f99f12e43cb3e4d2d6c33d35e8');
    const drive=asset(s,'FindAction',x,'Drive',true);
    for(const [index,n] of [-1,0,1,127,65535,65536,2147483647].entries()){
        call(s,'InputAction','set_Priority',drive,n);
        assert.equal(call(s,'InputAction','get_Priority',drive),[0,0,1,127,65535,65535,65535][index]);
    }
    call(s,'InputAction','set_Priority',drive,127);
    const prioritized=save(s,x);
    assert.equal(sha(prioritized),'5de1cb70d6f35c91effeb329454fbff7cc4bfb075a969d74cf8d19c82984414d');
    const y=read(s,prioritized);
    assert.equal(save(s,y),prioritized);
    assert.equal(call(s,'InputAction','get_Priority',asset(s,'FindAction',y,'Drive',true)),127);
    const legacy=make({actionJson:1});
    assert.equal(save(legacy,read(legacy,prioritized)),save(legacy,read(legacy,source)));
});

test('Input action assets retain declaration order, IDs and composite parts after a binding override',()=>{
    const s=make();
    const source=readFileSync('Validation/Fixtures/Rally.inputactions','utf8');
    const x=read(s,source),serialized=save(s,x),raw=JSON.parse(serialized);
    assert.equal(serialized.length,6172);
    assert.equal(raw.version,1);
    assert.equal(save(s,read(s,serialized)),serialized);
    assert.deepEqual(raw.maps,JSON.parse(source).maps);
    assert.deepEqual(raw.controlSchemes,JSON.parse(source).controlSchemes);
    const drive=asset(s,'FindAction',x,'Cockpit/Drive',true);
    assert.equal(drive.bindings.length,6);
    assert.equal(asset(s,'FindAction',x,drive.guid),drive);
    call(s,'InputActionRebindingExtensions','ApplyBindingOverride',null,drive,0,'<Gamepad>/rightStick');
    assert.equal(save(s,x),serialized);
    call(s,'InputAction','Enable',drive);
    s.actions.setGamepad({rightStick:[.31,.72]});s.tick(.016);
    assert.equal(drive.value.x,.31);
    assert.equal(drive.value.y,.72);
    for(const bad of [null,'','{','[]','{"maps":[{}]}','{"maps":[{"name":"New","actions":[{"name":"bad","type":"toggle"}]}]}']){
        assert.throws(()=>asset(s,'LoadFromJson',x,bad),e=>e.managed===true);
        assert.equal(asset(s,'FindAction',x,'drive'),drive);
        assert.equal(save(s,x),serialized);
    }
    s.actions.setGamepad({rightStick:[.12,-.75]});s.tick(.016);
    assert.equal(drive.value.y,-.75);
    call(s,'InputAction','Dispose',drive);
    assert.equal(drive.enabled,false);
});

test('Legacy processor lists migrate only on versionless InputActionAsset imports',()=>{
    const s=make({inputProcessors:true,types:{$processors:{'Demo.GainProcessor':{
        name:'GainProcessor',parameters:{mode:['mode','System.Int32',['2','7','14']]}}}}});
    call(s,'InputSystem','RegisterProcessor',null,'Demo.GainProcessor','Gain');
    const raw='Gain(mode=1,negative,strength=1.00),invert',canonical='Gain(mode=7,negative=true,strength=1);invert';
    const data={name:'Stored',maps:[{name:'Move',actions:[{name:'Motor',type:'Value',processors:raw}]}]};
    const processor=x=>JSON.parse(save(s,x)).maps[0].actions[0].processors;
    const a=read(s,data);
    assert.equal(processor(a),canonical);
    assert.equal(processor(read(s,save(s,a))),canonical);
    assert.equal(processor(read(s,{...data,version:1})),raw);
    const maps=call(s,'InputActionMap','FromJson',null,JSON.stringify(data));
    assert.equal(maps[0].actions[0].processors,raw);
    const old=make({actionJson:0});
    assert.equal(JSON.parse(save(old,read(old,data))).maps[0].actions[0].processors,raw);
    data.maps[0].actions[0].processors='scale(factor=2';
    assert.throws(()=>read(s,data),e=>e.$type==='System.ArgumentException');
});

test('Flat action lists merge case-insensitive map names and preserve unknown bindings',()=>{
    const s=make(),data={actions:[{name:'Core/Press',expectedControlLayout:'Button',bindings:[{path:'<Mouse>/press'}]},
        {name:'CORE/Move',passThrough:true},{name:'Free'}],
        maps:[{name:'Core',actions:[{name:'Jump'}],bindings:[{action:'Other',path:'<Keyboard>/escape'}]}]};
    const maps=call(s,'InputActionMap','FromJson',null,JSON.stringify(data));
    const result=JSON.parse(call(s,'InputActionMap','ToJson',null,maps)).maps;
    assert.equal(result.length,2);
    assert.deepEqual(result[0].actions.map(a=>a.type),['Button','PassThrough','Value']);
    assert.deepEqual(result[0].bindings.map(b=>b.action),['Press','Other']);
    assert.equal(result[1].name,'');
    assert.equal(result[1].actions[0].name,'Free');
});

test('The stick radial scale rounds at the same steps as the Unity 6.7 player',()=>{
    // Binary32 values read from the stock Gamepad Visualizer in the
    // standalone player, plus the two thresholds and the zero case.
    const samples=[
        [0,0,0,0],[.125,0,0,0],[0,.925,0,.9999999403953552],
        [.125,-.75,.1305626481771469,-.7833758592605591],
        [.375,-.75,.39887285232543945,-.7977457046508789],
        [.625,-.75,.6401843428611755,-.7682212591171265],
        [.75,-.75,.7071068286895752,-.7071068286895752],
        [.875,-.75,.7592566013336182,-.6507914066314697]
    ];
    const s=polyScene({v:1,nodes:[],input:[]},[]);
    for(const [x,y,a,b] of samples){
        s.actions.setGamepad({leftStick:[x,y],rawSticks:true});s.tick(.016);
        const pad=call(s,'Gamepad','get_current',null);
        const stick=call(s,'Gamepad','get_leftStick',pad);
        const processed=control(s,stick);
        assert.equal(processed.x,a);
        assert.equal(processed.y,b);
    }
});
