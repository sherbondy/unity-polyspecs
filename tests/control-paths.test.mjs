import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyControlPaths} from '../tools/control-paths.mjs';

const system='InputSystem.InputSystem',pad='InputSystem.Gamepad',touch='InputSystem.Touchscreen';
const ctl='InputSystem.InputControl',dev='InputSystem.InputDevice',path='InputSystem.InputControlPath';
const token='InputSystem.Utilities.InternedString',button='InputSystem.Controls.ButtonControl';
function rig(){
    const layouts=[['Gamepad',''],['Touchscreen','Pointer'],['Pointer',''],['Stick','Vector2'],['Axis',''],['Button','Axis']];
    function device(type){
        return [-1,type,type,type,null,[],[],'InputSystem.'+type,24,0,'Default','System.Byte[]'];
    }
    function row(id,name,layout,title=name,short=null,aliases=[],usages=[]){
        return [id,name,layout,title,short,aliases,usages,'InputSystem.Controls.'+layout+'Control',
            layout==='Stick'?8:4,0,'Default',layout==='Stick'?'Vector2':'System.Single'];
    }
    const keys=[device('Gamepad'),
        row(0,'buttonSouth','Button','Fire','A',['launch','a'],['Submit','PrimaryAction']),
        row(0,'buttonEast','Button','Return','B',['back'],['Cancel']),
        row(0,'leftStick','Stick','Left Stick','LS',[],['Primary2DMotion']),
        row(3,'x','Axis','Left Stick X','LS X'),row(3,'y','Axis','Left Stick Y','LS Y')];
    const inputPaths={Gamepad:keys,Touchscreen:[device('Touchscreen'),
        ...Array.from({length:40},(_,i)=>row(0,'point'+i,'Button'))],
        $items:{Gamepad:[null,keys.slice(1,4).map(([,n,k,d,s,,u])=>[n,k,d,s,0,u])],
            Stick:[null,[['x','Axis','X',null,0,[]],['y','Axis','Y',null,0,[]]]]}};
    const input=['<Gamepad>{Pilot}/launch','<Gamepad>/b*','<Gamepad>/leftStick/x','<Gamepad>/{PrimaryAction}']
        .map((p,i)=>({name:'case'+i,type:'action',kind:0,bindings:[{path:p}]}));
    const s=polyScene({v:1,inputLayouts:layouts,inputPaths,input,nodes:[],guids:true,bindingDetails:true,
        inputUsers:true,touches:true,valueContracts:true},[],{});
    const call=(...args)=>s.actions.call(...args);
    const sys=(n,...args)=>call(system,n,null,args);
    const get=(x,k)=>call(ctl,'get_'+k,x,[]);
    const q=(n,...args)=>call(path,n,null,args);
    const step=(state={})=>{s.actions.setGamepad(state);s.tick(.02)};
    step();
    const gamepad=call(pad,'get_current',null,[]),screen=call(touch,'get_current',null,[]);
    return {s,call,sys,get,q,step,gamepad,screen};
}

test('Discovery, action controls and device properties share identities across aliases and parents',()=>{
    const {s,call,sys,get,q,gamepad:g}=rig();
    const fire=call(pad,'get_buttonSouth',g,[]);
    assert.equal(sys('FindControl','<Gamepad>/launch'),fire);
    assert.equal(sys('FindControl','/gamepad/BUTTONsouth'),fire);
    assert.equal(sys('FindControl','<Gamepad>/#(Fire)'),fire);
    assert.equal(sys('FindControl','<Gamepad>/{Submit}'),fire);
    assert.equal(sys('FindControl','<Gamepad>/unknown'),null);
    assert.equal(sys('FindControl','<Gamepad>/leftStick/x'),get(get(g,'children')[2],'children')[0]);
    assert.equal(get(get(g,'children')[1],'parent'),g);
    assert.equal(get(fire,'device'),g);
    assert.equal(get(fire,'path'),'/Gamepad/buttonSouth');
    assert.equal(get(fire,'displayName'),'Fire');
    assert.equal(get(fire,'aliases')[0].text,'launch');
    assert.equal(get(fire,'usages')[1].text,'PrimaryAction');
    assert.equal(get(fire,'valueSizeInBytes'),4);
    assert.equal(get(fire,'valueType'),'System.Single');
    assert.equal(q('Matches','<Gamepad>/launch',fire),0);
    assert.equal(q('Matches','<Gamepad>/{PrimaryAction}',fire),1);
    assert.equal(q('MatchesPrefix','<Gamepad>',fire),1);
    assert.equal(q('Combine',g,'/a'),'/Gamepad//a');
    assert.equal(q('TryFindControl',g,'skip<Gamepad>/a',4),fire);
    assert.equal(call(path,'TryFindChild',g,[g,'*',0],button),fire);
    assert.equal(call(ctl,'get_Item',g,['a']),fire);
    assert.throws(()=>call(ctl,'get_Item',g,['missing']),{$type:'System.Collections.Generic.KeyNotFoundException'});
    assert.throws(()=>call(ctl,'TryGetChildControl',g,['leftStick'],button),{$type:'System.InvalidOperationException'});
    assert.throws(()=>q('Matches',null,fire),{$type:'System.ArgumentNullException'});
    const state={},out=k=>s.ref(state,k,null);
    assert.equal(q('ToHumanReadableString','<Gamepad>/leftStick/x',out('layout'),out('path'),4,null),'LS/X [Gamepad]');
    assert.deepEqual(state,{layout:'Gamepad',path:'leftStick/x'});
    assert.equal(q('ToHumanReadableString','<Gamepad>/a',6,g),'A');
    assert.equal(q('TryGetControlLayout','<Gamepad>/leftStick/x'),'Axis');
    assert.equal(q('TryGetControlLayout','<Gamepad>/b*'),'Button');
    assert.equal(q('TryGetControlLayout','<Gamepad>/*//x'),'*');
    const parts=q('Parse','<Gamepad>{LeftHand}{Pilot}/#(Left\\) Trigger)fire\\/left');
    assert.deepEqual(Array.from(parts[0].usages),['LeftHand','Pilot']);
    assert.equal(parts[1].displayName,'Left\\) Trigger');
    assert.equal(parts[1].name,'fire\\/left');
});

test('Searching a large hierarchy does not poll controls until first read',()=>{
    const {s,call,sys,screen}=rig();
    const prior=s.contacts.read;
    let reads=0;
    s.contacts.read=(...args)=>{reads++;return prior(...args)};
    const all=call(dev,'get_allControls',screen,[]);
    const listed=sys('FindControls','<Pointer>/point*');
    assert.equal(listed.$controls.length,40);
    assert.equal(all[37],listed.$controls[37]);
    s.tick(.02);
    assert.equal(reads,0);
    call(ctl,'ReadValueAsObject',all[12],[]);
    assert.equal(reads,1);
    s.tick(.02);
    assert.equal(reads,2);
});

test('Usage changes resolve enabled actions, aliases deliver values and removed devices disappear',()=>{
    const {s,call,sys,get,step,gamepad:g}=rig();
    const [role,any,axis,primary]=[0,1,2,3].map(i=>s.actions.at(i));
    const controls=x=>call('InputSystem.InputAction','get_controls',x,[]);
    for(const action of [role,any,axis,primary])call('InputSystem.InputAction','Enable',action,[]);
    assert.equal(controls(role).length,0);
    sys('SetDeviceUsage',g,'Pilot');
    const south=sys('FindControl','<Gamepad>/a');
    assert.equal(controls(role)[0],south);
    step({buttonSouth:true,leftStick:[.7,-.25]});
    assert.equal(role.value,1);
    assert.equal(primary.value,1);
    assert.equal(any.value,1);
    assert.equal(role.activeControl,south);
    assert.equal(controls(any).length,2);
    assert.equal(get(controls(axis)[0],'name'),'x');
    assert(axis.value>0);
    sys('RemoveDeviceUsage',g,'pilot');
    step({buttonSouth:true});
    assert.equal(controls(role).length,0);
    assert.equal(role.pressed,false);
    assert.equal(controls(primary)[0],south);
    assert.equal(sys('GetDeviceById',g.deviceId),g);
    step(null);
    assert.equal(sys('GetDeviceById',g.deviceId),null);
    assert.equal(call(dev,'get_added',g,[]),0);
    assert.equal(sys('FindControl','<Gamepad>/a'),null);
    assert.equal(sys('FindControls','<Gamepad>/*').$controls.length,0);
});

test('Interned names retain spelling, value semantics, empty values and boxing',()=>{
    const {s,call}=rig();
    const make=value=>call(token,'.ctor',null,[value]);
    const one=make('First'),two=make('first');
    assert.equal(s.boxes.equal(one,two),true);
    assert.equal(s.boxes.hash(one),s.boxes.hash(two));
    assert.equal(s.boxes.label(s.boxes.wrap(token,one)),'First');
    assert.equal(call(token,'ToString',s.zero(token),[]),'');
    assert.equal(call(token,'ToLower',s.zero(token),[]),null);
    assert.equal(call(token,'op_Equality',null,[one,'FIRST']),1);
    assert.equal(call(token,'op_Equality',null,[s.zero(token),'']),0);
});

test('Signed C# controls match the Unity Play Mode trace including role changes and binding overrides',()=>{
    const proof=JSON.parse(readFileSync(new URL('../Validation/simulator/controlpaths.json',import.meta.url)));
    assert.match(proof.unity,/^6000\.7\./);
    assert.equal(verifyControlPaths(proof),0);
    const data=Buffer.from(proof.comparison.simulator,'base64');
    data.writeFloatLE(42,data.length-4);
    proof.comparison.simulator=data.toString('base64');
    assert.throws(()=>verifyControlPaths(proof));
});
