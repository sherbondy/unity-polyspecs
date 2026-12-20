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

function driving(){
    // An idle touch HUD still advertises a Gamepad, with zero controls.
    const paths=['leftStick/x','rightTrigger','leftTrigger','leftStick','buttonSouth'];
    const actions=paths.map(name=>({type:'action',name,kind:0,bindings:[{path:'<Gamepad>/'+name}]}));
    const s=polyScene({v:1,xr:{hands:true},camera:1,aspect:16/9,display:true,hasDisplay:true,
        panelInput:{mode:'Driving'},onScreen:true,input:actions,nodes:[
            {id:1,camera:true,projection:{ortho:false,fov:55},enableActions:[0,1,2,3,4]},
            {id:2,onScreen:[{path:'<Gamepad>/rightTrigger',enabled:true},
                {path:'<Gamepad>/leftStick',range:40,mode:1,enabled:true}]}
        ]},[]);
    const step=()=>s.tick(1/60);
    const screen=polyScreenMapping(s.doc.aspect);
    function grip(x=0,y=0,held=true){
        s.spatial.update({slot:1,x:.5+4.5*x/screen.width,y:.5+4.5*y/screen.height,held});
        step();
    }
    const value=i=>s.actions.at(i).value;
    step();
    assert(s.actions.onScreen.busy());
    assert(s.panel.driving);
    return {s,grip,step,value};
}

test('Driving keeps full steering at full throttle and releases both axes on loss',()=>{
    const {s,grip,step,value}=driving();
    grip();
    grip(.1,-.12);
    assert.equal(value(0),0);
    assert.equal(value(2),0);
    grip(-1.1,1.1);
    assert.equal(value(0),-1);
    assert.equal(value(3).x,-1);
    assert.equal(value(3).y,0);
    assert.equal(value(1),1);
    assert.equal(value(2),0);
    assert.equal(value(4),0);
    grip(.565,-1.1);
    assert(Math.abs(value(0)-.5)<1e-5);
    assert.equal(value(1),0);
    assert.equal(value(2),1);
    s.spatial.update({slot:1,cancel:true});
    step();
    assert.equal(s.panel.stick,null);
    for(const i of [0,1,2,4])assert.equal(value(i),0);
});

test('Driving arbitrates gamepad, touch HUD and hand actuation independently',()=>{
    const {s,grip,step,value}=driving();
    s.actions.setGamepad({leftStick:[.75,0],leftTrigger:.87});
    grip();
    grip(-.565,.565);
    assert.equal(value(0),.75);
    assert(Math.abs(value(1)-.5)<1e-5);
    assert(Math.abs(value(2)-.87)<1e-5);
    grip(-1.01,.565);
    assert.equal(value(0),-1);
    const hud=s.map[2];
    s.actions.onScreen.route(hud,'OnPointerDown',{pointerId:42});
    step();
    assert.equal(value(1),1);
    s.actions.onScreen.route(hud,'OnPointerUp',{pointerId:42});
    step();
    assert(Math.abs(value(1)-.5)<1e-5);
    s.actions.setGamepad(null);
    grip(0,0,false);
    for(const i of [0,1,2])assert.equal(value(i),0);
});

test('A pointer action coexists with keyboard, mouse and gamepad bindings without synthetic double presses',()=>{
    const bindings=[['<Mouse>/leftButton','<Gamepad>/rightTrigger'],['<Keyboard>/space','<Gamepad>/buttonSouth'],
        ['<Mouse>/rightButton'],['<Keyboard>/enter'],['<Gamepad>/buttonSouth']];
    const input=bindings.map((paths,index)=>({type:'action',name:'Key'+index,kind:0,bindings:paths.map(path=>({path}))}));
    const s=polyScene({v:1,xr:{hands:true},camera:1,aspect:16/9,display:true,hasDisplay:true,
        panelInput:{mode:'Adaptive'},input,nodes:[{id:1,camera:true,projection:{ortho:true,size:5},enableActions:input.map((a,i)=>i)}]},[]);
    const step=()=>s.tick(1/60),screen=polyScreenMapping(s.doc.aspect);
    const values=()=>input.map((_,i)=>s.actions.at(i).value);
    const send=(slot,held,k)=>{
        const b=s.panel.buttons.find(b=>b.key===k);
        if(k)assert(b,k+' is reachable');
        s.spatial.update({slot,x:b ? b.x/screen.width+.5 : .7,y:b ? b.y/screen.height : .55,held});
        step();
    };
    step();
    assert.deepEqual(Array.from(s.panel.buttons,b=>b.key),['space','mouse1','return','pad/buttonsouth']);
    send(2,true);assert.deepEqual(values(),[1,0,0,0,0]);
    send(1,true,'space');assert.deepEqual(values(),[1,1,0,0,0]);
    send(2,false);assert.deepEqual(values(),[0,1,0,0,0]);
    s.spatial.update({slot:1,cancel:true});step();assert.deepEqual(values(),[0,0,0,0,0]);
    send(1,true,'mouse1');assert.deepEqual(values(),[0,0,1,0,0]);
    send(1,false);send(2,true,'return');assert.deepEqual(values(),[0,0,0,1,0]);
    send(2,false);send(1,true,'pad/buttonsouth');assert.deepEqual(values(),[0,1,0,0,1]);
    send(1,false);assert.deepEqual(values(),[0,0,0,0,0]);
    s.call('InputSystem.InputAction','Disable',s.actions.at(0),[]);step();
    assert(!s.panel.pointer);
    send(2,true);assert.equal(values()[1],1);send(2,false);assert.equal(values()[1],0);
});
