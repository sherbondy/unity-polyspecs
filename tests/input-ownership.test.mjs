import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function session(){
    const input=[{type:'asset',name:'Shared',maps:[1],schemes:[
        {name:'Desktop',bindingGroup:'Keys',requirements:[{controlPath:'<Keyboard>'},{controlPath:'<Mouse>'}]},
        {name:'Controller',bindingGroup:'Pad',requirements:[{controlPath:'<Gamepad>'}]}]},
        {type:'map',name:'UI',actions:[2]},
        {type:'action',map:1,name:'Submit',kind:1,bindings:[
            {path:'*/{Submit}',action:'Submit'},
            {path:'<Gamepad>/buttonSouth',groups:'Keys',action:'Submit'}]}];
    const gamepad=[[-1,'Gamepad','Gamepad','Gamepad',null,[],[],'InputSystem.Gamepad',4,0,'Default','System.Single',[0,0,224,'GPAD']],
        [0,'buttonSouth','Button','Button South','A',['a','cross'],['PrimaryAction','Submit'],
            'InputSystem.Controls.ButtonControl',4,8,'Default','System.Single',[0,6,1,'BIT ']]];
    const s=polyScene({v:1,xr:{hands:true},camera:1,aspect:1.6,display:true,hasDisplay:true,
        panelInput:{mode:'Adaptive'},input,players:true,inputUsers:true,bindingDetails:true,guids:true,
        inputPaths:{Gamepad:gamepad,$items:{}},inputLayouts:[['Gamepad',''],['Button','Axis']],
        valueContracts:true,inputEvents:{platform:11},int64:true,buffers:true,
        nodes:[{id:1,camera:true,projection:{ortho:true,size:5}},
            {id:2,player:{enabled:false,asset:0,notifications:3,defaultMap:'UI'}}]},[]);
    const obj=s.map[2],p=obj.player,api='InputSystem.InputSystem';
    function enable(){p.$enabled=true;s.actions.activate(obj)}
    const pad=()=>s.actions.call(api,'AddDevice',null,[null],'InputSystem.Gamepad');
    const paired=()=>s.actions.call(p.$type,'get_devices',p,[]);
    return {s,p,pad,enable,paired,frame:()=>s.tick(1/30)};
}

test('A real device is available before the projected desktop controls have received input',()=>{
    const {p,pad,enable,paired,frame}=session();
    const device=pad();
    enable();
    assert.equal(p.currentControlScheme,'Controller');
    assert.deepEqual(Array.from(paired(),d=>d.deviceId),[device.deviceId]);
    frame();
    assert.equal(p.currentControlScheme,'Controller');
});

test('Starting the panel preserves an explicit pairing until a mouse is used',()=>{
    const {s,p,pad,enable,paired,frame}=session();
    enable();
    assert.equal(p.currentControlScheme,'Desktop');
    const device=pad();
    s.actions.call(p.$type,'SwitchCurrentControlScheme',p,['Controller',[device]]);
    frame();
    assert.equal(p.currentControlScheme,'Controller');
    assert.equal(paired()[0],device);
    s.actions.setMouse({click:true});
    frame();
    assert.equal(p.currentControlScheme,'Desktop');
});

test('Ungrouped UI bindings work across schemes without broadening explicit mask comparisons',()=>{
    const {s,pad,enable}=session();
    const device=pad();
    enable();
    const a=s.actions.at(2),b=s.actions.bindings,mask=a.map.asset.mask;
    assert.equal(mask.groups,'Pad');
    assert.equal(b.accepts(a,a.bindings[0]),true);
    assert.equal(b.accepts(a,a.bindings[1]),false);
    const entries=s.actions.entries(a);
    assert.equal(entries.length,1);
    assert.equal(entries[0].c.sourceDevice,device);
    assert.equal(entries[0].c.name,'buttonsouth');
    const binding=s.actions.call('InputSystem.InputAction','get_bindings',a,[])[0];
    assert.equal(s.actions.call('InputSystem.InputBinding','Matches',mask,[binding]),0);
});

test('Before the first real pointer sample, a mouse stays at the default state across pause and resume',()=>{
    const {s,frame}=session();
    const mouse=s.actions.call('InputSystem.Mouse','get_current',null,[]);
    const ctl=s.actions.call('InputSystem.Pointer','get_position',mouse,[]);
    const position=()=>{
        const {x,y}=s.actions.call('InputSystem.InputControl','ReadValue',ctl,[]);
        return [x,y];
    };
    frame();
    assert.deepEqual(position(),[0,0]);
    s.pause(true);s.pause(false);frame();
    assert.deepEqual(position(),[0,0]);
    s.spatial.update({slot:2,x:.5,y:.5,held:false});frame();
    const size=k=>s.call('Screen','get_'+k,null,[]);
    assert.deepEqual(position(),[.5*size('width'),.5*size('height')]);
});

test('A genuine first press is delivered even when it arrives before the first frame',()=>{
    const {s,p,pad,enable,frame}=session();
    pad();
    enable();
    assert.equal(p.currentControlScheme,'Controller');
    s.actions.setMouse({click:true});frame();
    assert.equal(p.currentControlScheme,'Desktop');
});
