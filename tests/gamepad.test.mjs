import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyScreenMapping} from '../tools/runtime.mjs';

function fixture(mode='Adaptive',options={}){
    const actions=[
        {name:'Walk',bindings:[{composite:'2DVector'},...['w','a','s','d'].map((key,i)=>({path:'<Keyboard>/'+key,part:['up','left','down','right'][i]}))]},
        {name:'Use',bindings:[{path:'<Mouse>/leftButton'}]},
        {name:'Tool',bindings:[{path:'<Keyboard>/q'}]},
        {name:'Pan',bindings:[{path:'<Gamepad>/leftStick'}]}
    ].map(a=>({type:'action',kind:0,...a}));
    const s=polyScene({v:1,xr:{hands:true},camera:1,aspect:1.6,display:true,hasDisplay:true,panelInput:{mode,...options},
        input:actions,nodes:[{id:1,camera:true,projection:{ortho:true,size:5},enableActions:[0,1,2,3]}]},[]);
    const screen=polyScreenMapping(s.doc.aspect);
    const value=i=>s.actions.at(i).value;
    const step=()=>s.tick(1/60);
    const aim=(slot,x,y,held=false)=>s.spatial.update({slot,x,y,held});
    const key=(slot,k,held)=>{
        const b=s.panel.buttons.find(b=>b.key===k);
        aim(slot,.5+b.x/screen.width,b.y/screen.height,held);
    };
    const read=(name,arg)=>s.call('Input',name,null,[arg]);
    step();
    return {s,step,aim,key,value,read};
}
test('Panel devices stay addressable during scene loads and expose direct pointer and key controls',()=>{
    const {s,step,aim,key}=fixture('Adaptive',{keys:['f5','f9']});
    const invoke=(type,n,self,...args)=>s.actions.call('InputSystem.'+type,n,self,args);
    const current=name=>invoke(name,'get_current',null);
    const listed=()=>invoke('InputSystem','get_devices',null);
    const byType=name=>s.actions.call('InputSystem.InputSystem','GetDevice',null,[],'InputSystem.'+name);
    const mouse=current('Mouse'),keyboard=current('Keyboard');
    assert(mouse&&keyboard);
    assert.equal(current('Gamepad'),null);
    const position=invoke('Pointer','get_position',mouse);
    const primary=invoke('Mouse','get_leftButton',mouse);
    const save=invoke('Keyboard','get_f5Key',keyboard);
    const button=(c,k)=>invoke('Controls.ButtonControl','get_'+k,c);
    const read=()=>invoke('InputControl','ReadValue',position);
    aim(2,.75,.25);step();
    const size=k=>s.call('Screen','get_'+k,null,[]);
    assert.equal(read().x,.75*size('width'));
    assert.equal(read().y,.25*size('height'));
    aim(2,.75,.25,true);step();
    assert.equal(button(primary,'wasPressedThisFrame'),1);
    aim(2,.75,.25);step();
    assert.equal(button(primary,'wasReleasedThisFrame'),1);
    key(2,'f5',true);step();
    assert.equal(button(save,'wasPressedThisFrame'),1);
    assert.equal(button(primary,'isPressed'),0);
    step();assert.equal(button(save,'wasPressedThisFrame'),0);
    s.spatial.update({slot:2,cancel:true});step();
    assert.equal(button(save,'wasReleasedThisFrame'),1);
    for(const active of [false,true]){
        s.doc.display=active;step();
        assert.equal(current('Mouse'),mouse);
        assert.equal(current('Keyboard'),keyboard);
        assert.equal(byType('Mouse'),mouse);
        assert.equal(byType('Keyboard'),keyboard);
        for(const d of [mouse,keyboard])assert.equal(listed().filter(x=>x===d).length,1);
    }
});
test('Panel controls respect Pointer Only and do not invent keyboard or mouse hardware in a spatial scene',()=>{
    const {s}=fixture('PointerOnly');
    const current=(app,k)=>app.actions.call('InputSystem.'+k,'get_current',null,[]);
    assert(current(s,'Mouse'));
    assert.equal(current(s,'Keyboard'),null);
    const world=polyScene({v:1,nodes:[],input:[]},[]);
    for(const name of ['Keyboard','Mouse','Gamepad'])assert.equal(current(world,name),null);
    world.actions.setKeys(['f5']);
    world.actions.setMouse({click:true});
    world.tick(.016);
    assert(current(world,'Mouse')&&current(world,'Keyboard'));
    world.actions.setMouse(null);world.actions.setKeys(null);world.tick(.016);
    assert.equal(current(world,'Mouse'),null);
    assert.equal(current(world,'Keyboard'),null);
});
test('Holding a stick leaves the other hand free for use and release',()=>{
    const {s,step,aim,value,read}=fixture();
    assert(s.panel.enabled);
    aim(2,.9,.1);aim(1,.1,.2);step();
    assert.equal(value(0).x,0);assert.equal(value(3).y,0);
    assert.equal(s.input.point.x,.9);
    aim(1,.2,.3,true);step();
    assert.equal(value(1),0);
    aim(1,.4,.3,true);aim(2,.73,.82,true);step();
    assert.equal(value(0).x,1);assert.equal(value(3).x,1);
    assert.equal(value(1),1);assert.equal(s.input.point.x,.73);
    assert.equal(read('GetAxis','Horizontal'),1);
    assert.equal(read('GetKeyDown',100),1);
    aim(2,.76,.7);step();
    assert.equal(read('GetKeyDown',100),0);
    assert.equal(read('GetKey','d'),1);
    assert.equal(value(0).x,1);assert.equal(value(1),0);
    s.spatial.update({slot:1,cancel:true});step();
    assert.equal(read('GetKeyUp',100),1);assert.equal(read('GetKey',100),0);
    assert.equal(value(0).x,0);assert.equal(value(3).x,0);assert.equal(s.panel.stick,null);
});
test('Screen keys trigger original actions, suppress game clicks and release on loss',()=>{
    const {s,key,step,aim,read,value}=fixture();
    key(2,'q',false);step();assert(s.panel.hover(s.panel.buttons.at(-1)));
    key(2,'q',true);step();assert.equal(value(2),1);assert.equal(read('GetKeyDown','q'),1);
    assert.equal(value(1),0);
    aim(2,.2,.4,true);step();assert.equal(value(1),0);assert.equal(value(2),1);
    s.spatial.update({slot:2,cancel:true});step();assert.equal(value(2),0);
    key(0,'',true);step();aim(0,.1,.2,true);step();
    assert(value(0).y>.5);assert.equal(value(1),0);
    aim(0,.1,.2);step();assert.equal(value(0).y,0);
    s.call('InputSystem.InputAction','Disable',s.actions.at(0),[]);
    s.call('InputSystem.InputAction','Disable',s.actions.at(3),[]);
    step();assert(!s.panel.movement);
    aim(1,.4,.4,true);step();assert.equal(value(1),1);
    s.pause(true);s.pause(false);step();assert.equal(value(1),0);
});
test('Pointer-only mode preserves left clicks and never steers just by aiming',()=>{
    const {s,step,aim,value}=fixture('PointerOnly');
    aim(1,.02,.95,true);step();assert.equal(value(1),1);
    assert.equal(value(0).x,0);assert.equal(value(3).y,0);
    assert(!s.panel.enabled);
});
