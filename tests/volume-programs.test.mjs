import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const core='Rendering.VolumeComponent',manager='Rendering.VolumeManager',profile='Rendering.VolumeProfile';
const scalar='Rendering.FloatParameter',strength='Fields.Intensity',effect='Fields.Weather';

function room(override=true){
    const events=[];
    const components={[effect]:{$keys:[],$paths:[['amount'],['fog','density']],...(override?{$override:1}:{})}};
    const parameters={[scalar]:{base:scalar},[strength]:{base:'Rendering.VolumeParameter`1',Interp:2,OnEnable:3,OnDisable:4,Release:5}};
    const types={
        [effect]:{$init:0,$fields:['active','amount','fog']},$bases:{[effect]:['Fields.Base',core,'ScriptableObject','Object']},
        $data:{[scalar]:{$fields:['m_Value','m_OverrideState']},[strength]:{$fields:['m_Value','m_OverrideState','offset']},
            'Fields.Fog':{$fields:['density']}}
    };
    const field=(type,v)=>({$type:type,m_Value:v,m_OverrideState:1});
    const assets=[{type:effect,name:'Day',fields:{active:1,amount:field(scalar,5),
        fog:{$type:'Fields.Fog',density:{...field(strength,10),offset:2}}}},
        {type:profile,name:'Sky',fields:{components:[{$asset:0}]}}];
    const s=polyScene({v:1,post:{components,parameters},types,assets,
        nodes:[{id:1,postVolumes:[{enabled:true,weight:.5,profile:{$asset:1}}]}]},[
        (r,[x])=>{
            r.call(core,'.ctor',x,[]);
            r.call(core,'set_displayName',x,['Weather']);
            x.amount=r.call(scalar,'.ctor',null,[1,0]);
            x.fog={$type:'Fields.Fog',density:{$type:strength,offset:1}};
            r.call('Rendering.VolumeParameter`1','.ctor',x.fog.density,[2,0]);
        },
        (r,[x,target,t])=>r.call(core,'Override',x,[target,t*t]),
        (r,[p,from,to,t])=>{p.m_Value=from+(to-from)*t*t*p.offset},
        (r,[p])=>events.push(['enable',p]),
        (r,[p])=>events.push(['disable',p]),
        (r,[p])=>events.push(['release',p])
    ]);
    const manage=(op,...args)=>s.call(manager,op,null,args);
    const stack=manage('CreateStack'),state=s.call('Rendering.VolumeStack','GetComponent',stack,[effect]);
    const v=s.map[1].volumes[0],update=()=>manage('Update',stack,null,1);
    return {s,v,manage,update,state,stack,events};
}

test('custom volume overrides use live typed parameters, reset between evaluations and release each owned stack once',()=>{
    const {s,v,manage,update,state,stack,events}=room();
    const [a,d]=state.parameters,c=v.sharedProfile.components[0];
    assert.equal(d,state.fog.density);
    assert.equal(s.call(core,'get_displayName',state,[]),'Weather');
    assert.equal(c.fog.density.m_Value,10);
    assert.equal(c.fog.density.value,10);
    assert.equal(c.amount.overrideState,1);
    update();
    assert.equal(a.value,2);
    assert.equal(d.m_Value,2.5);
    assert.equal(d.overrideState,1);
    update();
    assert.equal(d.value,2.5);
    c.amount.m_OverrideState=0;
    v.weight=1;
    update();
    assert.equal(a.value,1);
    assert.equal(d.value,10);
    assert.notEqual(c.fog.density,d);
    manage('DestroyStack',stack);
    manage('DestroyStack',stack);
    assert.deepEqual(events.filter(([,p])=>p===d).map(([k])=>k),['enable','disable','release']);
});

test('Volume.profile makes independent typed field copies and keeps shared values intact',()=>{
    const {s,v,state,update}=room(false);
    const local=s.call('Rendering.Volume','get_profile',v,[]);
    const a=local.components[0],source=v.sharedProfile.components[0];
    assert.notEqual(a,source);
    assert.notEqual(a.fog.density,source.fog.density);
    assert.notEqual(a.amount,source.amount);
    assert.equal(a.fog.density.offset,2);
    assert.equal(a.parameters[1],a.fog.density);
    assert.equal(a.fog.density.m_Value,10);
    a.fog.density.m_Value=18;
    a.amount.value=9;
    assert.equal(source.fog.density.value,10);
    assert.equal(source.amount.value,5);
    update();
    assert.equal(state.amount.value,5);
    assert.equal(state.fog.density.value,6);
    s.call('Rendering.Volume','set_profile',v,[null]);
    update();
    assert.equal(state.amount.value,3);
    assert.equal(state.fog.density.value,4);
});

test('custom fields retain property storage when constructed at runtime and profile inheritance excludes exact types',()=>{
    const {s,manage,state}=room(false);
    const p=s.post.create(profile),entry=s.call(profile,'Add',p,[1],effect);
    assert.equal(entry.amount.value,1);
    assert.equal(entry.fog.density.offset,1);
    assert.equal(entry.fog.density.m_OverrideState,1);
    assert.equal(s.call(profile,'HasSubclassOf',p,[effect]),0);
    assert.equal(s.call(profile,'HasSubclassOf',p,['Fields.Base']),1);
    s.call(scalar,'set_value',entry.amount,[.5]);
    assert.equal(entry.amount.m_Value,.5);
    s.call(core,'SetAllOverridesTo',entry,[0]);
    assert.equal(entry.fog.density.m_OverrideState,0);
    assert.equal(s.call(core,'AnyPropertiesIsOverridden',entry,[]),0);
    const prior=manage('GetVolumeComponentDefaultState',effect);
    s.call(scalar,'Override',entry.amount,[8]);
    manage('SetCustomDefaultProfiles',[p]);
    const weather=manage('GetVolumeComponentDefaultState',effect);
    assert.equal(!!prior.$dead,true);
    assert.equal(weather.amount.value,8);
    assert.notEqual(state,weather);
    assert.equal(weather.fog.density.value,2);
});
