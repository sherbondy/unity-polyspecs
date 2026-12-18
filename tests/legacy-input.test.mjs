import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const digital=(name,positive,negative=[],extra={})=>({name,positive,negative,type:0,sensitivity:3,gravity:2,snap:true,...extra});
const mouse=(name,axis,invert=false)=>({name,axis,type:1,sensitivity:.1,invert});
const joystick=(name,axis,joy=0,invert=false)=>({name,type:2,axis,joy,dead:.11,invert});
function sample(axes,options={},fields={}){
    const s=polyScene({v:1,nodes:[],display:true,xr:{hands:true},aspect:2,viewportWidth:1000,
        panelInput:{mode:'Adaptive',keys:[],axes:false},inputManager:{axes,keys:[],names:axes.map(d=>d.name),...options},...fields},[]);
    const read=(k,...args)=>s.call('Input',k,null,args);
    const tick=(dt=.05)=>s.tick(dt);
    tick();
    const panel=(key,held,slot=2)=>{
        const b=s.panel.buttons.find(x=>x.key===key);
        assert(b,'control '+key);
        s.spatial.update({slot,held,x:.5+b.x/60,y:b.y/30});
    };
    return {s,tick,read,panel};
}
const near=(actual,expected)=>assert(Math.abs(actual-expected)<.00001,actual+' vs '+expected);
test('Input Manager channels keep alternate keys, joystick duplicates and primary presses independent',()=>{
    const {s,tick,read,panel}=sample([
        digital('Jump',['space','k']),digital('Jump',['joystick button 0']),digital('Pause',['escape']),
        digital('Fire1',['left ctrl','mouse 0']),digital('Fire1',['joystick button 2']),
        joystick('Walk',1,0,true),digital('Walk',['up','w'],['down','s'])
    ]);
    assert.deepEqual(Array.from(s.panel.buttons,b=>b.key),['','space','esc']);
    assert.equal(s.panel.buttons[1].label,'Jump');
    s.spatial.update({slot:1,held:true,x:.3,y:.5});
    s.spatial.update({slot:1,held:true,x:.3,y:.5+(.13+.87*.55)*4.5/30});
    panel('space',true);tick();
    near(read('GetAxis','Walk'),.55);
    for(const name of ['GetButton','GetButtonDown']){
        assert.equal(read(name,'Jump'),1);
        assert.equal(read(name,'Fire1'),0);
        assert.equal(read(name,'Pause'),0);
    }
    assert.equal(read('GetKey',32),1);
    assert.equal(read('GetKeyDown','space'),1);
    assert.equal(read('GetKeyDown','w'),1);
    assert.equal(read('GetKey',273),1);
    assert.equal(read('GetMouseButton',0),0);
    s.legacy.setKeys(['k']);panel('space',false);tick();
    assert.equal(read('GetButtonDown','Jump'),0);
    assert.equal(read('GetButton','Jump'),1);
    assert.equal(read('GetKeyUp',32),1);
    s.legacy.setKeys([]);panel('esc',true);tick();
    assert.equal(read('GetButton','Jump'),0);
    assert.equal(read('GetButtonUp','Jump'),1);
    assert.equal(read('GetButtonDown','Pause'),1);
    assert.equal(read('GetKey',27),1);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(read('GetButtonUp','Pause'),1);
    s.spatial.update({slot:2,held:true,x:.2,y:.6});tick();
    assert.equal(read('GetButtonDown','Fire1'),1);
    assert.equal(read('GetKey',323),1);
    assert.equal(read('GetButton','Jump'),0);
    assert.equal(read('GetButton','Pause'),0);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(read('GetButtonUp','Fire1'),1);
});
test('Digital acceleration, gravity, snap and reset use each real frame once at any time scale',()=>{
    const {s,tick,read}=sample([digital('lift',['i'],['j']),digital('pan',['i'],['j'],{invert:true,snap:false})]);
    s.time.timeScale=0;
    s.legacy.setKeys(['i']);tick(.1);
    near(read('GetAxis','lift'),.3);near(read('GetAxis','lift'),.3);
    near(read('GetAxisRaw','pan'),-1);
    tick(.1);
    near(read('GetAxis','lift'),.6);
    s.legacy.setKeys(['j']);tick(.05);
    near(read('GetAxis','lift'),-.15);near(read('GetAxis','pan'),-.45);
    s.legacy.setKeys([]);tick(.025);
    near(read('GetAxis','lift'),-.1);
    s.legacy.setKeys([105]);tick();
    assert.equal(read('get_anyKeyDown'),1);
    read('ResetInputAxes');
    assert.equal(read('GetAxisRaw','lift'),0);
    assert.equal(read('GetKey',105),0);
    assert.equal(read('get_anyKey'),0);
    tick();near(read('GetAxis','lift'),.15);
    assert.equal(read('GetButtonDown','lift'),0);
    assert.equal(read('GetButton','lift'),1);
    assert.throws(()=>read('GetAxis','Lift'),e=>e.$type==='UnityEngine.UnityException');
});
test('Mouse delta follows the same pointer only, including wheel, rapid clicks and switched hands',()=>{
    const {s,tick,read}=sample([mouse('Orbit',0),mouse('Rise',1,true),mouse('Zoom',2),digital('Context',['mouse 1'])]);
    s.primary(.3,.2,false,0,2);tick();
    near(read('GetAxis','Orbit'),0);
    s.primary(.32,.25,false,0,2);tick();
    near(read('GetAxis','Orbit'),2);near(read('GetAxisRaw','Rise'),-2.5);
    s.primary(.8,.9,false,0,1);tick();
    near(read('GetAxisRaw','Orbit'),0);near(read('GetAxisRaw','Rise'),0);
    s.screen.setMouse({secondaryClick:true,scroll:[1,-1]});
    s.screen.setMouse({scroll:[4,-1]});tick();
    near(read('GetAxis','Zoom'),-.2);
    for(const suffix of ['Down','Up']){
        assert.equal(read('GetMouseButton'+suffix,1),1);
        assert.equal(read('GetButton'+suffix,'Context'),1);
        assert.equal(read('GetKey'+suffix,'mouse 1'),1);
    }
    assert.equal(read('GetButton','Context'),0);
    tick();near(read('GetAxis','Zoom'),0);assert.equal(read('GetButtonUp','Context'),0);
});
test('Indexed joystick and gamepad channels honor dead zones, magnitude, disconnect and reset',()=>{
    const {s,read,tick}=sample([joystick('Look',4,0,true),joystick('Second',4,2),joystick('Spare',27,16),
        digital('Attack',['joystick button 2']),digital('Crouch',['joystick 2 button 1'])],{}, {input:[]});
    s.actions.setGamepad({rightStick:[0,.8],buttonWest:true});
    s.legacy.setJoystick(2,{axes:[0,0,0,0,.09],buttons:[1],name:'Arcade'});
    s.legacy.setJoystick(16,{axes:Array(28).fill(.67)});
    tick();
    near(read('GetAxisRaw','Look'),.8);near(read('GetAxis','Second'),0);near(read('GetAxis','Spare'),.67);
    assert.equal(read('GetJoystickNames').length,16);
    assert.equal(read('GetJoystickNames')[2],'');
    assert.equal(read('IsJoystickPreconfigured','Arcade'),1);
    assert.equal(read('GetButtonDown','Attack'),1);
    assert.equal(read('GetKeyDown',352),1);assert.equal(read('GetKeyDown',332),1);
    assert.equal(read('GetButton','Crouch'),1);
    s.legacy.setJoystick(2,{axes:[0,0,0,0,.95]});tick();
    near(read('GetAxis','Look'),-.95);assert.equal(read('GetButtonUp','Crouch'),1);
    s.actions.setGamepad(null);s.legacy.setJoystick(2,null);s.legacy.setJoystick(16,null);tick();
    assert.equal(read('GetButtonUp','Attack'),1);assert.equal(read('GetJoystickNames').length,0);
    for(const args of [[0,{}],[17,{}],[1,{axes:[NaN]}],[1,{axes:Array(29).fill(0)}],[1,{buttons:[20]}]])
        assert.throws(()=>s.legacy.setJoystick(...args));
});
test('Keyboard injection reaches both systems, including edge pairs, named modifiers, keypad and focus loss',()=>{
    const {s,read,tick}=sample([digital('Boost',['left ctrl','[0]'])],{}, {input:[]});
    s.actions.setKeys(['LeftControl']);tick();
    assert.equal(read('GetKeyDown',306),1);
    assert.equal(read('GetKeyDown',305),0);
    assert.equal(read('GetButton','Boost'),1);
    s.actions.setKeys([]);tick();
    s.actions.setKeys(['Keypad0','F15']);s.actions.setKeys([]);tick();
    assert.equal(read('GetButtonDown','Boost'),1);
    assert.equal(read('GetButtonUp','Boost'),1);
    assert.equal(read('GetKeyDown',296),1);
    s.actions.setKeys(['Keypad0']);tick();
    assert.equal(read('GetKey',256),1);
    s.pause(true);s.pause(false);tick();
    assert.equal(read('get_anyKey'),0);
    assert.equal(read('GetButton','Boost'),0);
});
test('Single-action shortcuts preserve the primary pinch and Pointer Only keeps distinct named keys off the panel',()=>{
    const {s,read,tick}=sample([],{keys:[32]});
    s.primary(.2,.3,true);tick();assert.equal(read('GetKeyDown',32),1);
    assert.equal(read('GetKeyDown',13),0);
    const p=sample([digital('Jump',['space'])],{}, {panelInput:{mode:'PointerOnly'}});
    p.s.primary(.2,.3,true);p.tick();
    assert.equal(p.read('GetButton','Jump'),0);assert.equal(p.s.panel.enabled,false);
});

test('automatic joystick labels stay compact and preserve the selected device',()=>{
    const {s,tick,panel,read}=sample([],{keys:[350,509,330,325]});
    assert.deepEqual(Array.from(s.panel.buttons,b=>b.label),['J1 B0','J8 B19','J B0','M2']);
    panel('joystick8button19',true);tick();
    assert.equal(read('GetKeyDown',509),1);
    assert.equal(read('GetKey',349),1);
    assert.equal(read('GetKey',369),0);
    panel('joystick8button19',false);tick();
    assert.equal(read('GetKeyUp','joystick 8 button 19'),1);
});
