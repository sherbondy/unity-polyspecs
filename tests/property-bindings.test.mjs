import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const utility='Animations.GenericBindingUtility',bound='Animations.BoundProperty',generic='Animations.GenericBinding';
function setup(){
    const entries=[
        ['GameObject','m_IsActive',1,2086281974,0,0,'active',null],
        ['Light','m_Intensity',108,1487,0,0,'lampPower',null],
        ['Light','m_Color.g',108,9144,0,0,'lampColor.g',null],
        ['Transform',null,4,1,0,0,null,null],
        ['Beacon','level',114,301,0,1,'field:i:Beacon:level','Beacon'],
        ['Beacon','target',114,302,0,2,'object','Beacon'],
        ['Beacon','other',114,303,0,0,null,'Beacon']
    ];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],animation:true,files:true,
        clipEdits:true,clipPlayables:true,animationEvents:true,curves:true,resourceIndex:true,entityBits:64,buffers:true,collections:true,propertyBindings:{entries,
            sets:[[[0,3],[0]],[[1,2,3,4,5,6],[1,2,4,5,6]]]},
        nodes:[{id:1,name:'Rack',propertySet:0},{id:2,parent:1,name:'Lamp',propertySet:1},
               {id:3,name:'Copy',propertySet:0},{id:4,parent:3,name:'Lamp',propertySet:1}]},[]);
    const obj=i=>s.map[i].components.GameObject;
    for(const i of [2,4]){
        const n=s.map[i];n.light={intensity:i,color:{r:.25,g:.5,b:1,a:1}};
        n.components.Light={$type:'Light',$node:n};
        n.components.Beacon={$type:'Beacon',$node:n,level:3,target:obj(1)};
    }
    const root=obj(1),child=obj(2);
    const call=(op,...args)=>s.call(utility,op,null,args);
    const arr=(values,zero=0)=>s.buffers.fromValues('Unity.Collections.NativeArray`1',values.length,4,zero,8,values);
    function bind(owner,bindings){
        const r={};
        call('BindProperties',owner,arr(bindings,s.zero(generic)),s.ref(r,'floats'),s.ref(r,'discrete'),s.ref(r,'refs'),4);
        return r;
    }
    const get=(obj,key,...args)=>s.call(obj.$type,key,obj,args);
    const load=(buffer,i=0)=>s.buffers.get(buffer,i);
    const all=call('GetAnimatableBindings',child,root);
    return {s,root,child,obj,arr,call,bind,get,load,all,list:all.filter(b=>b.m_TypeID!==1)};
}

test('capture paths from one hierarchy and rebind float channels to another, preserving unkeyed color',()=>{
    const {s,root,child,obj,arr,call,bind,get,load,list}=setup(),r={};
    assert.equal(list.length,6);
    assert.equal(get(list[0],'get_transformPathHash'),s.animation.hash('Lamp')>>>0);
    assert.equal(call('CreateGenericBinding',s.map[2].components.Light,'m_Intensity',root,0,s.ref(r,'key')),1);
    assert.equal(r.key.m_PropertyName,1487);
    assert.equal(call('CreateGenericBinding',s.map[2].components.Light,'bad',root,0,s.ref(r,'bad')),0);
    assert.throws(()=>call('CreateGenericBinding',s.map[2].components.Transform,'m_LocalScale',root,0,s.ref(r,'bad')));
    const clip={$type:'AnimationClip',legacy:true,$clipData:{genericBindings:[[r.key.m_Path,1487,108,0,0,null]]}};
    const curves=call('GetCurveBindings',clip);
    const set=bind(obj(3),[curves[0],list[1],list[2]]);
    assert.equal(s.buffers.count(set.floats),2);
    const destination=arr([-7,-7,-7]);
    call('GetValues',set.floats,arr([2,0]),destination);
    assert.deepEqual([0,1,2].map(i=>load(destination,i)),[.5,-7,4]);
    call('SetValues',set.floats,arr([2,0]),arr([.75,10,9]));
    assert.equal(s.map[4].light.intensity,9);
    assert.equal(s.map[2].light.intensity,2);
    assert.equal(s.map[4].light.color.g,.75);
    assert.equal(s.map[4].light.color.r,.25);
    assert.equal(s.map[4].light.color.a,1);
});

test('native handles split integer and entity channels, support shared leases and reject stale access',()=>{
    const {s,root,obj,arr,call,bind,get,load,list}=setup(),bindings=[list[4],list[3],list[0]];
    const a=bind(root,bindings),b=bind(root,bindings);
    const handle=load(a.discrete);
    assert.equal(get(handle,'Equals',load(b.discrete)),1);
    assert.equal(get(handle,'Equals',s.call(bound,'get_Null',null,[])),0);
    assert.equal(get(list[3],'get_isDiscrete'),1);assert.equal(get(list[4],'get_isObjectReference'),1);
    const target=s.map[2].components.Beacon,entity=s.entityId(obj(3));
    call('SetValues',a.discrete,arr([-5]));
    call('SetValues',a.refs,arr([entity],s.zero('EntityId')));
    assert.equal(target.level,-5);assert.ok(target.target===obj(3));
    const out=arr([s.zero('EntityId')],s.zero('EntityId'));
    call('GetValues',b.refs,out);assert.equal(load(out).m_rawData,entity.m_rawData);
    call('UnbindProperties',a.discrete);call('SetValues',b.discrete,arr([8]));
    assert.equal(target.level,8);
    call('UnbindProperties',b.discrete);
    const c=bind(root,bindings);
    assert.equal(get(handle,'Equals',load(c.discrete)),0);
    assert.throws(()=>call('SetValues',a.discrete,arr([7])));
    assert.equal(target.level,8);
});

test('invalid lookups, bad indices and expired arrays fail before writing',()=>{
    const {s,root,arr,call,bind,list}=setup();
    assert.throws(()=>bind(root,[list[0],list[5]]));
    const {floats}=bind(root,list.slice(0,2));
    assert.throws(()=>call('SetValues',floats,arr([1,4]),arr([17,18])));
    assert.throws(()=>call('SetValues',floats,arr([7])));
    assert.equal(s.map[2].light.intensity,2);
    s.buffers.dispose(floats);
    assert.throws(()=>call('SetValues',floats,arr([1,2])));
});

test('discrete bindings reserve null float slots and indexed transfers leave those destinations intact',()=>{
    const {s,root,arr,call,bind,get,load,list}=setup();
    const props=bind(root,[list[0],list[3],list[1],list[4]]);
    const {floats,discrete,refs}=props;
    assert.deepEqual([floats,discrete,refs].map(x=>s.buffers.count(x)),[3,1,1]);
    const nil=s.call(bound,'get_Null',null,[]);
    assert.equal(get(load(floats,2),'Equals',nil),1);
    const numbers=arr([7,8,9]);
    const read=()=>[0,1,2].map(i=>load(numbers,i));
    call('GetValues',floats,numbers);
    assert.deepEqual(read(),[2,.5,9]);
    const map=arr([2,0,1]);
    call('SetValues',floats,map,arr([.25,-8,6.5]));
    call('GetValues',floats,map,numbers);
    assert.deepEqual(read(),[.25,.5,6.5]);
    const only=bind(root,[list[3]]);
    assert.equal(s.buffers.count(only.floats),1);
    call('UnbindProperties',only.floats);
    call('SetValues',floats,arr([5,.75,12]));
    assert.equal(s.map[2].light.intensity,5);
    assert.equal(s.map[2].components.Beacon.level,3);
    call('UnbindProperties',floats);
    assert.throws(()=>call('GetValues',floats,numbers));
});

test('the active flag belongs to the animation path and can be rebound to a second root',()=>{
    const {s,call,root,child,obj,bind,arr,all,load}=setup(),r={};
    const own=call('GetAnimatableBindings',child,child);
    assert.equal(all.length,own.length+1);
    assert.ok(own.every(b=>!b.m_Path&&b.m_TypeID!==1));
    assert.deepEqual([all[0].m_PropertyName,all[0].m_TypeID,all[0].m_Flags],[2086281974,1,0]);
    assert.equal(call('CreateGenericBinding',child,'m_IsActive',root,1,s.ref(r,'key')),1);
    const fields=v=>[v.m_Path,v.m_PropertyName,v.m_TypeID,v.m_CustomType,v.m_Flags,v.m_ScriptEntityId.m_rawData];
    assert.deepEqual(fields(r.key),fields(all[0]));
    const set=bind(obj(3),[r.key]),value=arr([-1]);
    call('GetValues',set.floats,value);
    assert.equal(load(value),1);
    call('SetValues',set.floats,arr([0]));
    assert.equal(s.call('GameObject','get_activeSelf',obj(4),[]),0);
    assert.equal(s.call('GameObject','get_activeSelf',child,[]),1);
    assert.equal(call('CreateGenericBinding',root,'madeUpProperty',root,0,s.ref(r,'other')),1);
    assert.deepEqual([r.other.m_Path,r.other.m_PropertyName],[0,2333525851]);
    assert.throws(()=>bind(root,[r.other]),/No matching property/);
    assert.throws(()=>call('CreateGenericBinding',{$type:'RectTransform',$node:s.map[2]},'m_Pivot.x',root,0,s.ref(r,'invalid')));
});

test('legacy curve metadata follows runtime SetCurve, replacement, removal and ClearCurves',()=>{
    const {s,call,root}=setup();
    const clip=s.call('AnimationClip','.ctor',null,[]);
    const edit=(name,...args)=>s.call('AnimationClip',name,clip,args);
    const curve=s.call('AnimationCurve','Linear',null,[0,0,1,.75]);
    const snapshot=()=>call('GetCurveBindings',clip);
    edit('set_legacy',true);
    edit('SetCurve','Lamp','Light','m_Intensity',curve);
    const [initial]=snapshot();
    assert.deepEqual([initial?.m_TypeID,initial?.m_Path,initial?.m_PropertyName],[108,s.animation.hash('Lamp')>>>0,1487]);
    edit('SetCurve','Lamp','Light','m_Intensity',curve);
    edit('SetCurve','Lamp','GameObject','m_IsActive',curve);
    assert.equal(snapshot().length,2);
    edit('SampleAnimation',root,.5);
    assert.equal(s.map[2].light.intensity,.375);
    edit('SetCurve','Lamp','GameObject','m_IsActive',null);
    assert.deepEqual(Array.from(snapshot()),[initial]);
    edit('ClearCurves');
    assert.equal(snapshot().length,0);
    assert.equal(initial.m_TypeID,108);
    assert.equal(call('GetCurveBindings',{$type:'AnimationClip',legacy:false,$clipData:{genericBindings:[[9,8,7,0,0,null]]}}).length,0);
});

test('sampling a non-legacy clip needs an Animator on the target game object',()=>{
    const {s,root}=setup();
    const clip=s.call('AnimationClip','.ctor',null,[]);
    const edit=(name,...args)=>s.call('AnimationClip',name,clip,args);
    const curve=s.call('AnimationCurve','Linear',null,[0,0,1,.75]);
    edit('set_legacy',true);
    edit('SetCurve','Lamp','Light','m_Intensity',curve);
    edit('set_legacy',false);
    const sample=()=>{
        edit('SampleAnimation',root,.5);
        return s.map[2].light.intensity;
    };
    assert.equal(sample(),2);
    const child=s.animation.addAnimator(s.map[2]);
    assert.equal(sample(),2);
    s.animation.detach(child);
    const animation=s.animation.addAnimator(s.map[1],true);
    assert.equal(sample(),2);
    s.animation.detach(animation);
    const animator=s.animation.addAnimator(s.map[1]);
    assert.equal(sample(),.375);
    s.animation.detach(animator);
    s.map[2].light.intensity=4;
    assert.equal(sample(),4);
    edit('set_legacy',true);
    assert.equal(sample(),.375);
});
