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
