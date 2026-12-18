import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const close=(a,b,tolerance=2e-5)=>Math.abs(a-b)<tolerance;
const data=JSON.parse(readFileSync('Validation/Fixtures/inputs/reference.json'));
const ref=(s,a,key,...args)=>s.actions.call('InputSystem.InputAction',key,a,args);
function trace(s,actions){
    const send=s.broadcast,events=[];
    s.broadcast=(fn,args)=>{
        if(typeof fn==='function')return fn(args[0]);
        return send(fn,args);
    };
    for(const a of actions)for(const name of ['started','performed','canceled'])a[name]=ctx=>events.push(ctx);
    return events;
}
test('Play Mode and standalone agree on 330 action states, processed values and callback sequences',()=>{
    const {state:s,script,tick}=play('../Validation/Fixtures/inputs');
    script('InputProbe').trace=0;
    const actions=data.names.map(name=>s.doc.input.findIndex(a=>a.name===name&&a.type==='action')).map(id=>s.actions.at(id));
    assert.equal(actions.length,22);
    const events=trace(s,actions),errors=[];
    for(const [index,sample] of data.samples.entries()){
        events.length=0;
        s.actions.setGamepad({leftStick:sample.stick,rightTrigger:sample.trigger,leftTrigger:sample.other,
            leftShoulder:sample.modifier,buttonSouth:sample.button});
        tick(1,.05);
        sample.values.forEach((v,i)=>{
            const a=actions[i],observed=events.filter(e=>e.action===a).map(e=>e.phase).join('');
            const x=a.value?.x??a.value,y=a.value?.y??0;
            if(a.phase!==v.phase||!!a.pressed!==v.pressed||observed!==v.calls||!close(x,v.x)||!close(y,v.y))
                errors.push([index,a.name,[a.phase,!!a.pressed,observed,x,y],[v.phase,v.pressed,v.calls,v.x,v.y]]);
        });
    }
    assert.equal(errors.length,0,JSON.stringify(errors.slice(0,18)));
});
test('Script-created actions chain fluent binding expressions in the same Lens replay',()=>{
    const logs=[],source=readFileSync('Validation/Interop/InputTrace.js','utf8');
    const send=runInNewContext(source+';polyExtension',{print:m=>logs.push(m),global:{PolySpecs:{
        submit:d=>s.spatial.update(d),setController:(side,value)=>s.actions.setController(side,value)}}});
    const {state:s,tick}=play('../Validation/Fixtures/inputs',new Map(),{send});tick(20);
    assert.deepEqual(logs,['[PolySpecs] Input pipeline PASS']);
});

function fixture(defs,settings={},extra={}){
    const input=defs.map(d=>({type:'action',kind:0,...(typeof d==='string'?{bindings:[{path:d}]}:d)}));
    const s=polyScene({v:1,camera:1,aspect:2,inputSettings:settings,input,xr:{hands:true},nodes:[
        {id:1,camera:true,p:[.1,.2,-1.2],enableActions:input.map((_,i)=>i)}],...extra},[]);
    const actions=input.map((_,i)=>s.actions.at(i)),events=trace(s,actions);
    const tick=(n=1,dt=.04)=>{for(let i=0;i<n;i++)s.tick(dt)};
    const value=i=>actions[i].value;
    return {s,actions,tick,events,value};
}
const fallback=(name,a,b,c)=>({bindings:[{composite:name+'Fallback'},
    {part:'first',path:a},{part:'second',path:b},...c?[{part:'third',path:c}]:[]]});
test('Eye, HMD and hand fallbacks use source availability and tracking-space coordinates',()=>{
    const {s,tick,value,actions}=fixture([
        fallback('Vector3','<EyeGaze>/pose/position','<XRHMD>/centerEyePosition'),
        fallback('Quaternion','<EyeGaze>/pose/rotation','<XRHMD>/centerEyeRotation'),
        fallback('Integer','<EyeGaze>/pose/trackingState','<XRHMD>/trackingState'),
        fallback('Button','<EyeGaze>/pose/isTracked','<XRHMD>/isTracked'),
        fallback('Vector3','<XRHandDevice>{RightHand}/pinchPosition','<MetaAimHand>{RightHand}/devicePosition','<XRHMD>/devicePosition'),
        '<EyeGaze>/pose/isTracked','<AndroidMouseInteraction>/aim/position/x','<AndroidMouseInteraction>/scroll/y'],
        {},{xr:{hands:true,origin:2},nodes:[{id:1,parent:2,p:[.1,1,-.4],camera:true,enableActions:[0,1,2,3,4,5,6,7]},
            {id:2,p:[1,2,3],s:[2,2,2]}]});
    tick();
    assert(close(value(0).x,.1));assert(close(value(0).y,1));assert.equal(value(1).w,1);
    assert.equal(value(2),3);assert.equal(value(3),1);assert.equal(value(5),0);
    assert.equal(actions[4].activeControl.device,'xrhmd');
    s.spatial.update({slot:2,x:.6,y:.6,ray:[1.6,2,3,0,0,1]});
    s.actions.setGaze({position:[1,2,3],rotation:[0,1,0,0]});
    s.actions.setMouse({position:[1.4,2,3],rotation:[0,0,0,1],scroll:[1,-5]});tick();
    assert.equal(value(0).x,0);assert.equal(value(0).y,0);assert.equal(value(1).y,1);assert.equal(value(5),1);
    assert(close(value(4).x,.3));assert(close(value(6),.2));assert.equal(value(7),-5);
    s.spatial.update(hand(2,1.8,2,3));s.actions.setGaze(null);tick();
    assert(close(value(4).x,.4));assert(close(value(0).x,.1));assert.equal(value(5),0);
    s.pause(true);s.pause(false);tick();
    assert.equal(value(7),0);assert.equal(actions[4].activeControl.device,'xrhmd');
});
test('Gesture control coordinates, one-shot taps, cancellation, drag and signed two-hand twist',()=>{
    const {s,tick,value}=fixture(['fingerCount','tapStartPosition','dragStartPosition','dragCurrentPosition','dragDelta',
        'pinchGap','pinchGapDelta','twistDeltaRotation','twoFingerDragDelta','twoFingerDragStartPosition1'].map(k=>'<TouchscreenGestureInputController>/'+k));
    const aim=(slot,x,y,held=true)=>s.spatial.update({slot,x,y,held});
    tick();aim(1,.25,.5);tick();assert.equal(value(0),1);
    assert.equal(value(2).x,320);aim(1,.25,.5,false);tick();assert.equal(value(1).x,320);
    tick();assert.equal(value(1).x,0);
    aim(1,.25,.5);tick();s.spatial.update({slot:1,cancel:true});tick();assert.equal(value(1).x,0);
    aim(1,.25,.5);tick();aim(1,.375,.5);tick();
    assert.equal(value(3).x,480);assert.equal(value(4).x,160);
    aim(2,.625,.5);tick();assert.equal(value(0),2);assert.equal(value(5),320);assert.equal(value(6),0);
    aim(2,.375,.75);tick();
    assert.equal(value(5),160);assert.equal(value(6),-160);assert.equal(value(7),90);
    assert.equal(value(8).x,-160);assert.equal(value(8).y,80);assert.equal(value(9).x,480);
    aim(1,.5,.5,false);tick();assert.equal(value(4).x,0);assert.equal(value(4).y,0);
    aim(2,.375,.75,false);tick();assert.equal(value(1).x,0);
});
test('Timed interactions use unscaled time, preserve release context, support chains and cancel on loss',()=>{
    const {s,tick,actions,events}=fixture(['tap(duration=0.12),slowTap(duration=0.22)','hold(duration=0.18)',
        'tap','multiTap(tapCount=2,tapTime=0.16,tapDelay=0.16)'].map(interaction=>({kind:1,interaction,
            bindings:[{path:'<XRController>{RightHand}/{TriggerButton}'}]})));
    const pose=held=>s.spatial.update(hand(2,0,0,1,held));
    const calls=(i,phase)=>events.filter(c=>c.action===actions[i]&&c.phase===phase);
    s.time.timeScale=0;
    pose(true);tick(3);assert(ref(s,actions[1],'GetTimeoutCompletionPercentage')>.4);
    tick(5);assert.equal(calls(1,3).length,1);
    pose(false);tick();
    assert.equal(calls(0,3).length,1);assert.equal(calls(2,3).length,0);
    assert.equal(calls(1,4).at(-1).control.side,2);
    assert.equal(ref(s,actions[1],'WasCompletedThisFrame'),1);
    for(let i=0;i<2;i++){pose(true);tick();pose(false);tick()}
    assert.equal(calls(3,3).length,1);assert.equal(calls(2,3).length,2);
    pose(true);tick();s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(calls(2,3).length,2);assert.equal(calls(2,4).at(-1).control.side,2);
});
test('Modifier order, normalized 3D composites, button usages and optional controller channels',()=>{
    const {s,tick,value}=fixture([{bindings:[{composite:'TwoModifiers(modifiersOrder=1)'},{part:'modifier1',path:'<Keyboard>/ctrl'},
        {part:'modifier2',path:'<Keyboard>/shift'},{part:'binding',path:'<Keyboard>/e'}]},
        {bindings:[{composite:'3DVector(mode=1)',processors:'invertVector3(invertX=false,invertY=false),scaleVector3(z=2)'},
            {part:'up',path:'<Keyboard>/r'},{part:'forward',path:'<Keyboard>/w'}]},
        '<XRController>{LeftHand}/{Primary2DAxis}','<Gamepad>/leftStick/up','*/{Cancel}','*/{Submit}',
        '<HandInteraction>{RightHand}/pointerActivated','<MetaAimHand>{RightHand}/aimFlags']);
    s.actions.setKeys(['e']);tick();s.actions.setKeys(['ctrl','shift','e']);tick();assert.equal(value(0),0);
    s.actions.setKeys(['ctrl','shift']);tick();s.actions.setKeys(['e','ctrl','shift','r','w','escape']);tick();
    assert.equal(value(0),1);assert(close(value(1).y,Math.SQRT1_2));assert(close(value(1).z,-Math.SQRT2));
    assert.equal(value(4),1);assert.equal(value(5),0);
    s.actions.setGamepad({buttonSouth:true,leftStick:[.3,.8]});
    s.actions.setController(1,{primary2DAxis:[3,4]});s.spatial.update(hand(2,.2,0,1,true));tick();
    assert(close(value(2).x,.6));assert(close(value(3),.8));assert.equal(value(5),1);
    assert.equal(value(6),1);assert.equal(value(7),7);
    s.spatial.update({slot:1,cancel:true});tick();
    assert.equal(value(2).x,0);s.pause(true);s.pause(false);tick();
    assert.equal(value(0),0);assert.equal(value(5),0);
});

test('Native pinch bindings and separate controller triggers do not double-fire Select and Activate',()=>{
    const input=[{type:'map',name:'Interaction',actions:[1,2]},{type:'action',name:'Select',kind:1,map:0,
        bindings:[{path:'<XRHandDevice>{RightHand}/pinchTouched'},{path:'<XRController>{RightHand}/{GripButton}'}]},
        {type:'action',name:'Activate',kind:1,map:0,bindings:[{path:'<XRController>{RightHand}/{TriggerButton}'}]}];
    const s=polyScene({v:1,xr:{hands:true},input,nodes:[{id:1,enableActions:[0]}]},[]);
    s.spatial.update(hand(2,0,0,1,true));s.tick(.01);
    assert(s.actions.at(1).pressed);assert(!s.actions.at(2).pressed);
    s.actions.setController(2,{trigger:.9});s.tick(.01);assert(s.actions.at(2).pressed);
    s.actions.setController(2,null);s.tick(.01);
    assert(s.actions.at(1).pressed);assert(!s.actions.at(2).pressed);
});

test('named panel keys address matching actions independently of the pointer and physical devices',()=>{
    const defs=['<Keyboard>/space','<Keyboard>/enter','<Keyboard>/digit3','<Keyboard>/numpadEnter',
        '<Mouse>/rightButton','<Mouse>/middleButton','<Mouse>/leftButton'];
    const keys=['space','return','3','keypadenter','mouse1','mouse2'];
    const {s,tick,value}=fixture(defs,{}, {display:true,panelInput:{mode:'Adaptive',keys},
        inputManager:{axes:[],keys:[],names:[]}});
    tick();
    s.primary(.45,.4,true);
    tick();
    assert.equal(value(0),0);assert.equal(value(1),0);assert.equal(value(6),1);
    s.primary(.45,.4,false);tick();
    for(let i=0;i<keys.length;i++){
        const b=s.panel.buttons[i];
        assert.equal(b.key,keys[i]);
        if(i===1)s.actions.setKeys(['Other']);
        if(i===4)s.actions.setMouse({click:false});
        for(const held of [true,false]){
            s.spatial.update({slot:2,x:.5+b.x/60,y:b.y/30,held});
            tick();
            for(let j=0;j<defs.length;j++)assert.equal(value(j),+(held&&j===i),b.key+' '+defs[j]);
            const code=[32,13,51,271,324,325][i];
            assert.equal(s.call('Input',held?'GetKeyDown':'GetKeyUp',null,[code]),1);
        }
    }
});
