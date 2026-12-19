import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const type='InputSystem.UI.InputSystemUIInputModule',sysType='EventSystems.EventSystem';
function fixture({siblings=false,disabled=false,pre=false,dynamic=false,players=false}={}){
    const keys=[{composite:'2DVector'},{path:'<Keyboard>/a',part:'left'},{path:'<Keyboard>/d',part:'right'},
        {path:'<Keyboard>/w',part:'up'},{path:'<Keyboard>/s',part:'down'},{path:'<Gamepad>/dpad'}];
    const input=[{type:'asset',name:'Menu',maps:[1]},{type:'map',name:'UI',actions:[2,3,4]},
        {type:'action',map:1,name:'Navigate',kind:0,bindings:keys},{type:'action',map:1,name:'Submit',kind:1,bindings:[{path:'*/{Submit}'}]},
        {type:'action',map:1,name:'Cancel',kind:1,bindings:[{path:'*/{Cancel}'}]},
        {type:'reference',action:2},{type:'reference',action:3},{type:'reference',action:4}];
    const events=id=>({id,name:'Events'+id,events:{module:type,navigate:true,first:2},
        moduleInput:{asset:0,enabled:!disabled,moveRepeatDelay:.25,moveRepeatRate:.12,
            bindings:{move:5,submit:6,cancel:7}}});
    const element=(id,x,y=0,control={})=>({id,name:'Button'+id,p:[x,y,0],rect:[-45,-15,90,30],
        ui:{size:[90,30],control:{type:'UI.Button',enabled:true,interactable:true,events:{onClick:[]},...control}}});
    const s=polyScene({v:1,ui:true,moduleInput:true,defaultUIAsset:0,projectActions:pre?0:null,
        input,players,inputUsers:players,actionJson:players,bindingDetails:true,rebind:true,guids:true,nodes:[dynamic?{id:1,name:'Events1'}:events(1),element(2,0),element(3,100),
            element(4,200),element(5,100,-50,{type:'UI.Slider',min:0,max:100,value:25,direction:0,whole:false,events:{onValueChanged:[]}}),
            ...siblings?[events(6)]:[],
            ...players?[{id:7,name:'First',player:{enabled:true,asset:0,uiInputModule:{$id:1,kind:type}}},
                {id:8,name:'Second',player:{enabled:true,asset:0,uiInputModule:{$id:6,kind:type}}}]:[]]},[]);
    let m=s.map[1].uiModule;
    if(dynamic)m=s.call('GameObject','AddComponent',s.component(s.map[1],'GameObject'),[],type);
    const sys=s.map[1].components[sysType];
    const call=(name,...args)=>s.call(type,name,m,args);
    const tick=(v=.02)=>s.tick(v),key=(key,dt)=>{s.actions.setKeys(key?[key]:[]);tick(dt)};
    const select=id=>s.call(sysType,'SetSelectedGameObject',sys,[id?s.component(s.map[id],'GameObject'):null]);
    const selected=()=>sys.currentSelectedGameObject?.$node.id||null;
    const toggle=(id,on)=>s.call('Behaviour','set_enabled',s.map[id].uiModule,[+on]);
    s.actions.setGamepad({});key();
    return {s,m,sys,call,key,select,selected,toggle,tick};
}

test('The UI module uses live actions and unscaled repeat timing, including direction changes',()=>{
    const {s,sys,m,call,key,select,selected,tick}=fixture();
    assert.equal(sys.currentInputModule,m);
    assert.equal(call('get_move'),s.actions.at(5));
    assert.equal(call('get_actionsAsset'),s.actions.at(0));
    assert.equal(m.move.action.enabled,true);
    assert.equal(selected(),2);
    s.time.timeScale=0;
    key('d');assert.equal(selected(),3);
    tick(.2);assert.equal(selected(),3);
    tick(.07);assert.equal(selected(),4);
    key('a');assert.equal(selected(),3);
    sys.sendNavigationEvents=false;
    key();key('a');assert.equal(selected(),3);
    sys.sendNavigationEvents=true;
    key('s');assert.equal(selected(),5);
    key('d');
    assert.equal(s.map[5].control.value,35);
    key('w');assert.equal(selected(),3);
    key();select(2);
    s.actions.setGamepad({dpad:[1,0]});tick();
    assert.equal(selected(),3);
});

test('Action subscriptions survive shared owners, disabled modules and reassignment',()=>{
    for(const pre of [false,true]){
        const {s,toggle,call}=fixture({siblings:true,pre});
        const move=s.actions.at(2);
        assert(move.enabled);
        toggle(1,false);assert(move.enabled);
        toggle(6,false);assert.equal(!!move.enabled,pre);
        toggle(1,true);assert(move.enabled);
        call('set_move',null);assert.equal(!!move.enabled,pre);
        call('UnassignActions');assert.equal(call('get_actionsAsset'),null);
        call('AssignDefaultActions');assert.equal(call('get_move').action,move);assert(move.enabled);
    }
});

test('GameObject.AddComponent installs the default UI actions and exposes live settings',()=>{
    const {m,call,key,selected,select}=fixture({dynamic:true});
    assert.ok(m);
    assert.equal(call('get_move').action.name,'Navigate');
    select(2);key('d');assert.equal(selected(),3);
    assert.equal(call('get_moveRepeatDelay'),.5);
    call('set_moveRepeatRate',.4);assert.equal(call('get_moveRepeatRate'),.4);
    call('set_scrollDeltaPerTick',0);
    assert.equal(call('ConvertPointerEventScrollDeltaToTicks',{x:10,y:3}).x,0);
    call('set_scrollDeltaPerTick',5);
    assert.equal(call('ConvertPointerEventScrollDeltaToTicks',{x:10,y:3}).x,2);
});

test('PlayerInput follows private action copies, setup changes and disconnection',()=>{
    const {s,m}=fixture({siblings:true,players:true});
    const linked=s.map[6].uiModule,one=s.map[7].player,two=s.map[8].player;
    const call=(p,name,...args)=>s.call('InputSystem.PlayerInput',name,p,args);
    assert.equal(call(one,'get_uiInputModule'),m);
    assert.equal(call(two,'get_uiInputModule'),linked);
    assert.notEqual(one.asset,two.asset);
    assert.equal(linked.actionsAsset,two.asset);
    assert.equal(m.actionsAsset,one.asset);
    assert.equal(linked.move.action.map.asset,two.asset);
    assert.equal(linked.move.action.enabled,true);
    assert.notEqual(m.move.action,linked.move.action);
    const old=linked.move.action;
    call(two,'set_actions',one.asset);
    assert.notEqual(two.asset,one.asset);
    assert.equal(linked.actionsAsset,two.asset);
    assert.equal(linked.move.action.enabled,true);
    assert.equal(old.enabled,false);
    call(two,'set_uiInputModule',null);
    assert.equal(linked.move,null);
    assert.equal(linked.actionsAsset,null);
    assert.equal(m.move.action.enabled,true);
    assert.equal(call(two,'get_uiInputModule'),null);
    call(two,'set_uiInputModule',m);
    assert.equal(m.actionsAsset,two.asset);
    assert.equal(m.move.action.map.asset,two.asset);
});

function pointers({point='<Mouse>/position',click='<Mouse>/leftButton',extra={},xr,tracked=false}={}){
    const paths=[point,click,'<Mouse>/rightButton','<Mouse>/middleButton','<Mouse>/scroll'];
    const input=[{type:'asset',name:'Interface',maps:[1]},{type:'map',name:'UI',actions:[2,3,4,5,6]},
        ...paths.map((path,i)=>({type:'action',map:1,name:['Point','Click','RightClick','MiddleClick','ScrollWheel'][i],kind:2,
            bindings:[{path}]})),...paths.map((_,i)=>({type:'reference',action:2+i}))];
    if(tracked){
        input[1].actions.push(12,13);
        input.push({type:'action',map:1,name:'TrackedDevicePosition',kind:2,bindings:[{path:'<XRController>/pointerPosition'}]},
            {type:'action',map:1,name:'TrackedDeviceOrientation',kind:2,bindings:[{path:'<XRController>/pointerRotation'}]},
            {type:'reference',action:12},{type:'reference',action:13});
    }
    const modules={asset:0,bindings:{point:7,leftClick:8,rightClick:9,middleClick:10,scrollWheel:11,
        ...tracked?{trackedDevicePosition:14,trackedDeviceOrientation:15}:{}},...extra};
    const rect=[-.2,-.2,.4,.4];
    const s=polyScene({v:1,ui:true,camera:1,aspect:2,input,xr,moduleInput:true,defaultUIAsset:0,touches:true,
        bindingDetails:true,rebind:true,guids:true,nodes:[{id:4,name:'Origin',p:[2,0,0]},{id:1,name:'Camera',p:[0,0,-1],camera:true},
            {id:2,name:'Events',events:{module:type},moduleInput:modules},
            {id:3,name:'Target',p:[0,0,0],rect,ui:{ray:true,size:[.4,.4],
                control:{type:'UI.Toggle',enabled:true,value:0,interactable:true,events:{onValueChanged:[]}}}}]},[]);
    const sys=s.map[2].components[sysType],m=sys.currentInputModule,button=s.map[3].control;
    const call=(key,...args)=>s.call(type,key,m,args);
    const tick=()=>s.tick(1/30),events=[],hook=s.hook;
    s.hook=(n,name,args=[])=>{
        if(n.id===3&&name.startsWith('OnPointer')){
            const e=args[0];
            events.push({name,button:e.button,id:e.pointerId,type:e.$type,device:e.device?.deviceId,touch:e.touchId});
        }
        return hook(n,name,args);
    };
    s.actions.setKeys([]);
    const send=(x,on=false)=>{s.pointer(x,.5,on);tick()};
    return {s,sys,m,button,call,tick,send,events};
}
test('Pointer presses belong to the configured click action and raycast, including rebound keys',()=>{
    const {s,m,button,sys,call,send,tick,events}=pointers({click:'<Keyboard>/space'});
    send(.5);
    const mouse=m.point.action.activeControl;
    const id=s.call('InputSystem.InputControl','get_device',mouse,[]).deviceId;
    assert.equal(call('IsPointerOverGameObject',id),1);
    assert.equal(call('GetLastRaycastResult',id).gameObject.$node.id,3);
    assert.equal(s.call(sysType,'IsPointerOverGameObject',sys,[id]),1);
    send(.5,true);send(.5);
    assert.equal(events.filter(e=>e.name==='OnPointerDown').length,0);
    s.actions.setKeys(['space']);tick();
    s.actions.setKeys([]);tick();
    assert.equal(events.filter(e=>e.name==='OnPointerClick').length,1);
    assert.equal(events.find(e=>e.name==='OnPointerDown').id,id);
    assert.equal(button.value,1);
    assert.equal(sys.currentSelectedGameObject.$node.id,3);
    send(.96);
    assert.equal(call('IsPointerOverGameObject',id),0);
    assert.equal(call('GetLastRaycastResult',id).gameObject,null);
});

test('Right and middle clicks keep independent capture without firing a Toggle or duplicating hover',()=>{
    const {s,button,send,tick,events}=pointers();
    const mouse=buttons=>{s.actions.setMouse(buttons);tick()};
    send(.5);
    mouse({secondaryClick:true});
    mouse({secondaryClick:true,tertiaryClick:true});
    mouse({tertiaryClick:true});
    mouse({});
    assert.deepEqual(events.map(e=>[e.name,e.button]),[
        ['OnPointerEnter',0],['OnPointerDown',1],['OnPointerDown',2],
        ['OnPointerUp',1],['OnPointerClick',1],['OnPointerUp',2],['OnPointerClick',2]
    ]);
    assert.equal(+!!button.value,0);
    mouse({secondaryClick:true});
    send(.98);
    mouse({});
    assert.equal(events.filter(x=>x.name==='OnPointerClick').length,2);
    assert.equal(events.filter(x=>x.name==='OnPointerExit').length,1);
    mouse({});send(.5);
    mouse({click:true});mouse({});
    assert.equal(button.value,1);
});

test('A disabled module cancels capture, supports retained focus and respects the locked cursor policy',()=>{
    const {s,m,sys,send,call,events,button,tick}=pointers({extra:{deselectOnBackgroundClick:false}});
    send(.5);send(.5,true);send(.5);
    assert.equal(button.value,1);
    assert.equal(sys.currentSelectedGameObject.$node.id,3);
    send(.96,true);send(.96);
    assert.equal(sys.currentSelectedGameObject.$node.id,3);
    call('set_deselectOnBackgroundClick',1);
    send(.96,true);send(.96);
    assert.equal(sys.currentSelectedGameObject,null);
    s.screen.lockState=1;
    send(.5);
    assert.equal(call('IsPointerOverGameObject',-1),0);
    call('set_cursorLockBehavior',1);
    send(.95);
    assert.equal(call('IsPointerOverGameObject',-1),1);
    send(.95,true);
    s.call('Behaviour','set_enabled',m,[0]);
    tick();send(.95);
    assert.equal(call('IsPointerOverGameObject',-1),0);
    assert.equal(events.filter(x=>x.name==='OnPointerClick').length,1);
    assert.equal(events.filter(x=>x.name==='OnPointerUp').length,2);
});

test('A click and release in one frame is delivered once and event data can be inspected as either pointer type',()=>{
    const {s,send,tick,events,button,sys}=pointers();
    send(.5);
    s.pointer(.5,.5,true);s.pointer(.5,.5,false);tick();tick();
    assert.equal(button.value,1);
    assert.equal(events.filter(e=>e.name==='OnPointerClick').length,1);
    const data=s.ui.slots[0].data;
    const extended='InputSystem.UI.ExtendedPointerEventData';
    assert.equal(data.$type,extended);
    assert(s.matches(data,'EventSystems.BaseEventData'));
    assert(s.matches(data,'EventSystems.PointerEventData'));
    assert.equal(s.call(extended,'get_pointerType',data,[]),1);
    assert.equal(s.call(extended,'get_device',data,[]).deviceId,events[0].id);
    assert.equal(s.call(extended,'get_control',data,[]).path,'<Mouse>/position');
    const other=s.call(extended,'.ctor',null,[sys]);
    s.call(extended,'set_pointerType',other,[3]);
    assert.equal(s.call(extended,'get_pointerType',other,[]),3);
});

test('Two contacts have independent raycasts, device IDs, clicks and one-frame release retention',()=>{
    const {s,send,events,button,call,tick}=pointers({point:'<Touchscreen>/touch*/position',click:'<Touchscreen>/touch*/press'});
    const finger=(i,held,cancel=false)=>s.contacts.sample(i,.5,.5,held,1,cancel);
    finger(3,true);finger(4,true);tick();
    const downs=events.filter(e=>e.name==='OnPointerDown');
    assert.equal(downs.length,2);
    assert.notEqual(downs[0].id,downs[1].id);
    assert.equal(downs[0].device,downs[1].device);
    for(const {id,touch,device} of downs){
        assert.equal(id,(device<<24)+touch);
        for(const k of [id,touch,device]){
            assert.equal(call('IsPointerOverGameObject',k),1);
            assert.equal(call('GetLastRaycastResult',k).gameObject.$node.id,3);
        }
    }
    finger(3,false,true);tick();
    assert.equal(call('IsPointerOverGameObject',downs[0].id),0);
    assert.equal(call('IsPointerOverGameObject',downs[1].id),1);
    assert.equal(events.filter(e=>e.name==='OnPointerClick').length,0);
    finger(4,false);tick();
    assert.equal(events.filter(e=>e.name==='OnPointerClick').length,1);
    assert.equal(call('IsPointerOverGameObject',downs[1].id),1);
    tick();
    assert.equal(call('IsPointerOverGameObject',downs[1].id),0);
    assert.equal(events.filter(e=>e.name==='OnPointerExit').length,2);
    assert.equal(button.value,1);
});

test('Hand ray actions use their own origin, pose and trigger after an XR origin shift',()=>{
    const {s,m,events,sys,tick,call}=pointers({click:'<XRController>/trigger',tracked:true,xr:{hands:true},extra:{origin:4}});
    const aim=(slot,x,held=false)=>s.spatial.update({slot,x:.5,y:.5,ray:[x,0,-1,0,0,1],held,mode:1});
    aim(1,-2.1);aim(2,-1.9);tick();
    const left=s.ui.slots[1].data,right=s.ui.slots[2].data;
    assert(left&&right);
    assert.equal(left.pointerType,3);
    assert.notEqual(left.pointerId,right.pointerId);
    assert.equal(call('IsPointerOverGameObject',left.pointerId),1);
    assert.equal(call('GetLastRaycastResult',right.pointerId).gameObject.$node.id,3);
    assert.ok(Math.abs(left.trackedDevicePosition.x+.1)<.0001);
    assert.ok(Math.abs(right.trackedDevicePosition.x-.1)<.0001);
    assert.equal(events.filter(e=>e.name==='OnPointerEnter').length,2);
    aim(1,-2.1,true);tick();aim(1,-2.1,false);tick();
    assert.deepEqual(events.filter(e=>e.name==='OnPointerClick').map(e=>e.id),[left.pointerId]);
    s.call('Transform','set_position',m.xrTrackingOrigin,[{x:3,y:0,z:0}]);tick();
    assert.equal(call('IsPointerOverGameObject',-1),0);
    assert.equal(events.filter(e=>e.name==='OnPointerExit').length,2);
});

test('The last changed input wins for unified pointers and each controller keeps its own pointer in AllPointersAsIs',()=>{
    for(const pointerBehavior of [0,1,2]){
        const {s,events,send,tick}=pointers({click:'<XRController>/trigger',tracked:true,xr:{hands:true},extra:{pointerBehavior}});
        send(.5);
        const active=()=>Array.from(s.ui.slots).flatMap((p,index)=>p.hit?[index]:[]);
        assert.deepEqual(active(),[0]);
        const aim=(slot,x)=>s.spatial.update({slot,x:.5,y:.5,ray:[x,0,-1,0,0,1],held:false,mode:1});
        aim(1,-.06);aim(2,.1);tick();
        assert.deepEqual(active(),[[1,2],[2],[0,1,2]][pointerBehavior]);
        tick();tick();
        assert.deepEqual(active(),[[1,2],[2],[0,1,2]][pointerBehavior]);
        aim(1,-.08);tick();
        assert.deepEqual(active(),[[1,2],[1],[0,1,2]][pointerBehavior]);
        send(.51);
        assert.deepEqual(active(),pointerBehavior===2?[0,1,2]:[0]);
    }
});
