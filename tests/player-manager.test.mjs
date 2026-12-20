import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(behavior=0,overrides={}){
    const key='InputSystem.Keyboard',sys='InputSystem.InputSystem',user='InputSystem.Users.InputUser';
    function row(parent,name,block,layout,type){
        return [parent,name,layout,name,null,[],[],type,4,parent>=0?8:0,'Default','System.Single',block];
    }
    const code='InputSystem.Controls.KeyControl';
    const inputPaths={Keyboard:[
        row(-1,'keyboard',[0,0,128,'KEYS'],'Keyboard','InputSystem.FastKeyboard'),
        row(0,'a',[0,15,1,'BIT '],'Key',code),row(0,'b',[0,16,1,'BIT '],'Key',code),
        row(0,'space',[0,1,1,'BIT '],'Key',code)
    ],$items:{}};
    const input=[{type:'asset',name:'Actions',maps:[1]},{type:'map',name:'Drive',actions:[2,3]},
        {type:'action',map:1,name:'Join',guid:'join',kind:1,bindings:[{path:'<Keyboard>/a'}]},
        {type:'action',map:1,name:'Fire',guid:'fire',kind:1,bindings:[{path:'<Keyboard>/b'}]},
        {type:'reference',action:2},{type:'property',action:2,reference:4}];
    const playerManager={behavior,mode:3,action:{$action:5},split:true,prefab:{$id:2,kind:'GameObject'},...overrides};
    const s=polyScene({v:1,inputLayouts:[['Keyboard',''],['Key','Button'],['Button','Axis']],inputPaths,
        input,nodes:[{id:1,playerManager},{id:2,prefab:true,name:'Driver',player:{enabled:true,asset:0,
            defaultMap:'Drive',camera:{$id:3,kind:'Camera'},notifications:3}},
            {id:3,prefab:true,parent:2,camera:true,projection:{}}],
        inputUsers:true,players:true,playerManager:true,collections:true,bindingDetails:true,
        buffers:true,inputEvents:{platform:11},int64:true,keyNames:{1:'Space',15:'A',16:'B'},valueContracts:true},[]);
    const control=s.map[1].playerManager;
    const call=(name,...args)=>s.call(control.$type,name,control,args);
    const system=(name,...args)=>s.call(sys,name,null,args);
    const player=(p,name,...args)=>s.call('InputSystem.PlayerInput',name,p,args);
    const users=(name,...args)=>s.call(user,name,null,args);
    const keyboard=()=>s.call(sys,'AddDevice',null,[null],key);
    const press=(device,...keys)=>{
        const state=s.call('InputSystem.LowLevel.KeyboardState','.ctor',null,[keys]);
        system('QueueStateEvent',device,state);system('Update');
    };
    const rect=p=>{
        const r=s.call('Camera','get_rect',p.camera,[]);
        return [r.x,r.y,r.width,r.height];
    };
    const joined=[],left=[];
    const delegate=f=>({$nativeDelegate:f});
    call('add_onPlayerJoined',delegate(p=>joined.push(p)));
    call('add_onPlayerLeft',delegate(p=>left.push(p.playerIndex)));
    return {s,call,system,player,users,control,keyboard,press,rect,joined,left,delegate};
}

test('joining by button or action scopes identical controls to their players',()=>{
    for(const behavior of [0,1]){
        const {s,call,player,users,control,keyboard,press,rect,joined,left}=fixture(behavior);
        assert.equal(call('get_instance'),control);
        assert.equal(call('get_joiningEnabled'),1);
        assert.equal(player(null,'get_isSinglePlayer'),0);
        assert.equal(users('get_listenForUnpairedDeviceActivity'),behavior===0?1:0);
        const a=keyboard(),b=keyboard();
        const tap=(device,...keys)=>{press(device,...keys);press(device)};
        if(behavior===1){
            assert.notEqual(call('get_joinAction').action,s.actions.at(2));
            tap(a,16);
            assert.equal(joined.length,0);
        }
        tap(a,15,16);tap(a,15);
        assert.equal(joined.length,1);
        const first=joined[0];
        assert.equal(player(first,'get_playerIndex'),0);
        assert.deepEqual(rect(first),[0,0,1,1]);
        tap(b,15);
        assert.equal(joined.length,2);
        const second=joined[1];
        assert.notEqual(first.asset,second.asset);
        assert.equal(player(first,'get_devices')[0],a);
        assert.equal(player(second,'get_devices')[0],b);
        assert.equal(player(null,'FindFirstPairedToDevice',a),first);
        assert.deepEqual(rect(first),[0,0,.5,1]);
        assert.deepEqual(rect(second),[.5,0,.5,1]);
        const action=p=>p.asset.maps[0].actions[1];
        const fire=()=>joined.map(p=>s.call('InputSystem.InputAction','IsPressed',action(p),[]));
        for(const [device,expected] of [[a,[1,0]],[b,[0,1]]]){
            press(device,16);
            assert.deepEqual(fire(),expected);
            press(device);
            assert.deepEqual(fire(),[0,0]);
        }
        call('set_splitScreen',false);
        assert.deepEqual(rect(first),[0,0,1,1]);
        call('set_splitScreen',true);
        assert.deepEqual(rect(second),[.5,0,.5,1]);
        s.dispose(second.$node);
        assert.deepEqual(left,[1]);
        assert.equal(call('get_playerCount'),1);
        assert.deepEqual(rect(first),[0,0,1,1]);
        assert.equal(player(null,'FindFirstPairedToDevice',b),null);
        call('DisableJoining');
        assert.equal(player(null,'get_isSinglePlayer'),1);
        tap(b,15);
        assert.equal(joined.length,2);
        call('EnableJoining');call('EnableJoining');
        tap(b,15);
        assert.equal(joined.length,3);
        assert.equal(joined[2].playerIndex,1);
        s.dispose(control.$node);
        assert.equal(users('get_listenForUnpairedDeviceActivity'),0);
        assert.equal(call('get_instance'),null);
    }
});

test('manually join indexed players, respect limits, fixed grids and aspect ratio',()=>{
    const {s,control,call,keyboard,press,rect,joined}=fixture(2,{limit:2,area:[.25,0,.5,1],screens:3});
    const a=keyboard(),b=keyboard();
    press(a,15);
    assert.equal(joined.length,0);
    const first=call('JoinPlayer',2,1,null,[a]);
    assert(first);
    assert.equal(first.playerIndex,2);
    assert.deepEqual(rect(first),[.5,.5,.25,.5]);
    assert.equal(call('JoinPlayer',2,-1,null,b),null);
    const other=call('JoinPlayer',0,0,null,b);
    assert.deepEqual(rect(other),[.25,.5,.25,.5]);
    assert.equal(call('JoinPlayer',-1,-1,null,keyboard()),null);
    assert.equal(call('get_playerCount'),2);
    s.call('Behaviour','set_enabled',control,[false]);
    assert.equal(call('get_instance'),null);
    s.call('Behaviour','set_enabled',control,[true]);
    assert.equal(call('get_instance'),control);
    assert.equal(joined.length,4);
    const second=fixture(2,{maintain:true});
    second.call('JoinPlayer',-1,-1,null,second.keyboard());
    second.call('JoinPlayer',-1,-1,null,second.keyboard());
    assert.deepEqual(second.rect(second.joined[1]),[.5,.5,.5,.5]);
});

test('unpaired callbacks respect activity subscriptions, device filters and pairing within a packet',()=>{
    const {call,delegate,users,keyboard,press,joined}=fixture(2);
    const a=keyboard(),b=keyboard(),seen=[];
    const deny=delegate(()=>false),allow=delegate((d,ptr)=>d===a&&ptr.event.valid);
    users('add_onPrefilterUnpairedDeviceActivity',deny);
    users('add_onPrefilterUnpairedDeviceActivity',allow);
    const listen=delegate((c,ptr)=>{
        seen.push([c.name,ptr.event.deviceId]);
        call('JoinPlayer',-1,-1,null,a);
    });
    users('add_onUnpairedDeviceUsed',listen);
    press(a,15);press(a);
    assert.equal(seen.length,0);
    assert.throws(()=>users('set_listenForUnpairedDeviceActivity',-1));
    users('set_listenForUnpairedDeviceActivity',1);
    press(b,16);
    assert.equal(seen.length,0);
    press(a,15,16);
    assert.deepEqual(seen,[['a',a.deviceId]]);
    assert.equal(joined.length,1);
    press(a);press(a,15);
    users('remove_onUnpairedDeviceUsed',listen);
    users('remove_onPrefilterUnpairedDeviceActivity',deny);
    users('remove_onPrefilterUnpairedDeviceActivity',allow);
    call('set_joinBehavior',0);
    assert.equal(users('get_listenForUnpairedDeviceActivity'),2);
    press(b);press(b,16);
    assert.equal(joined.length,2);
    call('set_joinBehavior',1);
    assert.equal(users('get_listenForUnpairedDeviceActivity'),1);
    assert.equal(seen.length,1);
});
