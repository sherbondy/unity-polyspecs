import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function create(paths){
    const input=[
        {type:'asset',name:'Arcade',maps:[1]},
        {type:'map',name:'Game',actions:[2]},
        {type:'action',name:'Throw',map:1,kind:1,bindings:[{path:'<Gamepad>/buttonSouth'},{path:'<Gamepad>/buttonNorth'}]},
        {type:'reference',action:2}
    ];
    const inputPaths=paths?{Gamepad:[
        [-1,'Gamepad','Gamepad','Gamepad',null,[],[],'InputSystem.Gamepad',24,0,'Default','System.Byte[]'],
        ...['buttonSouth','buttonNorth'].map(name=>[0,name,'Button',name,null,[],[],
            'InputSystem.Controls.ButtonControl',4,0,'Default','System.Single'])]}:null;
    const inputLayouts=paths?[['Gamepad',''],['Button','Axis'],['Axis','']]:null;
    const s=polyScene({v:1,nodes:[],input,inputPaths,inputLayouts,guids:true,
        inputUsers:true,valueContracts:true,bindingDetails:true},[],{});
    const call=(type,name,x,...args)=>s.call(type,name,x,args);
    const object=x=>call('System.Object','ToString',x);
    const format=(pattern,...args)=>call('System.String','Format',null,pattern,...args);
    const source=s.actions;
    source.setGamepad({});s.tick(.02);
    return {call,object,format,s,source};
}
for(const paths of [false,true])test('virtual formatting preserves device and control paths '+(paths?'with captured layouts':'with compact layouts'),()=>{
    const {call,object,format,source}=create(paths);
    const pad=call('InputSystem.Gamepad','get_current',null);
    const button=call('InputSystem.Gamepad','get_buttonSouth',pad);
    const device='Gamepad:/Gamepad',control='Button:/Gamepad/buttonSouth';
    assert.equal(object(pad),device);
    assert.equal(object(button),control);
    assert.equal(call('InputSystem.InputControl','ToString',button),control);
    assert.equal(call('System.String','Concat',null,button,' on ',pad),control+' on '+device);
    assert.equal(format('{0} / {1}',pad,button),device+' / '+control);
    const name='Game/Throw[/Gamepad/buttonSouth,/Gamepad/buttonNorth]';
    assert.equal(object(source.at(2)),name);
    assert.equal(object(source.at(3)),'Arcade:Game/Throw');
    assert.equal(object(source.at(1)),'Arcade (UnityEngine.InputSystem.InputActionAsset):Game');
    assert.equal(object(source.at(0)),'Arcade (UnityEngine.InputSystem.InputActionAsset)');
    source.setGamepad(null);
    assert.equal(object(source.at(2)),'Game/Throw');
    assert.equal(object(pad),device);
});

test('boxed binding labels resolve the effective path and distinguish disabled bindings',()=>{
    const {s,object,format,call}=create(true);
    const type='InputSystem.InputBinding';
    const b={$type:type,$struct:true,action:'Fire',path:'<Gamepad>/buttonNorth',groups:'Pad;Pad2'};
    for(const [overridePath,suffix] of [[null,b.path],['<Keyboard>/e','<Keyboard>/e'],['','']]){
        b.overridePath=overridePath;
        const text='Fire:'+suffix+'[Pad;Pad2]';
        const box=s.boxes.wrap(type,b);
        assert.equal(object(box),text);
        assert.equal(call(type,'ToString',b),text);
        assert.equal(format('action {0}',box),'action '+text);
    }
    assert.equal(object({$type:'InputSystem.InputActionMap',actions:[]}),'<Unnamed Action Map>');
    assert.equal(object({$type:'InputSystem.InputAction',bindings:[]}),'<Unnamed>');
});
