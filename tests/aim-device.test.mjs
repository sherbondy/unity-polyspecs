import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const aim='XR.Hands.MetaAimHand',side=['','Left','Right'];
const fields=['aimFlags','pinchStrengthIndex','pinchStrengthMiddle','pinchStrengthRing','pinchStrengthLittle',
    'indexPressed','middlePressed','ringPressed','littlePressed'];
function make(enabled=true){
    const input=fields.map(k=>({type:'action',kind:0,bindings:[{path:'<MetaAimHand>{RightHand}/'+k}]}));
    const s=polyScene({v:1,camera:1,aspect:2,xr:{hands:true,aimDevice:enabled},input,nodes:[
        {id:1,camera:true,p:[.1,.2,-1.2],enableActions:input.map((_,i)=>i)}]},[]);
    const api=(name,x=null,...args)=>s.call(aim,name,x,args);
    const tick=(...list)=>{
        for(const sample of list)s.spatial.update(sample);
        s.tick(1/60);
    };
    const get=i=>api('get_'+side[i].toLowerCase());
    const read=(i,k)=>s.call('InputSystem.InputControl`1','ReadValue',api('get_'+k,get(i)),[]);
    const status=i=>fields.map(k=>read(i,k));
    return {get,api,tick,read,status,s,value:k=>s.actions.at(fields.indexOf(k)).value};
}
function sample(slot,width,distances,strength=0,held=false){
    const joints=new Array(26*7).fill(0);
    for(let i=0;i<26;i++)joints[7*i+6]=1;
    let mask=0;
    function set(i,x,y){
        mask|=1<<i;
        joints[7*i]=.09+x*width;
        joints[7*i+1]=-.2+y*width;
        joints[7*i+2]=.35;
    }
    set(0,.5,-1);set(1,.5,-.4);set(7,0,0);set(22,1,0);set(5,.25,.5);
    for(let i=0;i<4;i++)if(distances[i]!=null)set(10+i*5,.25,.5+distances[i]);
    return {slot,x:.2,y:.5,mode:1,strength,held,joints,mask,ray:[.1,-.2,.3,0,0,1]};
}
test('Aim controls resolve both usages and keep analog pinches independent across hands and scale',()=>{
    const {api,tick,get,status,s,value}=make();
    assert.equal(get(1),null);
    tick(sample(1,.1,[.1,1,.1,.8],.9,true),sample(2,.05,[.8,.22,.46,.7]));
    assert.equal(api('get_handedness',get(1)),1);
    assert.equal(api('get_handedness',get(2)),2);
    assert.notEqual(get(1),get(2));
    assert.deepEqual(status(1).map(x=>Math.round(x*10)/10),[23,.9,0,1,0,1,0,1,0]);
    const expected=[11,0,1,.5,0,0,1,0,0];
    assert.deepEqual(status(2).map(x=>Math.round(x*10)/10),expected);
    assert.deepEqual(fields.map(k=>Math.round(value(k)*10)/10),expected);
    tick(sample(2,-.12,[1,.22,.46,.7]));
    assert.deepEqual(status(2).map(x=>Math.round(x*10)/10),expected);
    assert.ok(Array.from(s.actions.call('InputSystem.InputSystem','get_devices',null,[])).includes(get(2)));
    const local=get(1);
    api('set_left',null,null);assert.equal(get(1),null);
    api('set_left',null,local);assert.equal(get(1),local);
});
test('Finger controls clear individually on partial tracking, cancellation and panel poke',()=>{
    const {tick,status,get}=make();
    const held=sample(2,.08,[.1,.1,.1,.1],1,true);
    tick(held);
    const right=get(2);
    assert.deepEqual(status(2),[63,1,1,1,1,1,1,1,1]);
    tick({...held,mask:held.mask&~(1<<20)});
    assert.deepEqual(status(2),[47,1,1,0,1,1,1,0,1]);
    tick({...held,mask:held.mask&~(1<<5)});
    assert.deepEqual(status(2),[7,1,0,0,0,1,0,0,0]);
    tick({...held,screenDirect:true});
    assert.deepEqual(status(2),[3,0,0,0,0,0,0,0,0]);
    tick({slot:2,cancel:true});
    assert.equal(get(2),right);
    assert.deepEqual(status(2),Array(9).fill(0));
    tick(sample(2,0,[0,0,0,0]));
    assert.deepEqual(status(2),[3,0,0,0,0,0,0,0,0]);
});
test('An aim ray alone carries the supplied index signal without synthesizing other fingers',()=>{
    const {tick,status,read}=make();
    const r={slot:2,x:.3,y:.5,ray:[.1,.2,.3,0,0,1],mode:1,strength:.8,held:true};
    tick(r);assert.deepEqual(status(2).map(x=>Math.round(x*10)/10),[7,.8,0,0,0,0,0,0,0]);
    tick({...r,strength:.81});assert.equal(read(2,'indexPressed'),1);
    const legacy=make(false);
    legacy.tick(r);
    assert(!legacy.s.actions.call('InputSystem.InputSystem','get_devices',null,[]).some(d=>d.$type===aim));
});

test('XRI button and analog readers follow one finger without changing the others',()=>{
    const s=polyScene({v:1,readers:true,xr:{hands:true,aimDevice:true},input:[],nodes:[]},[]);
    const api='XR.Interaction.Toolkit.Inputs.Readers.XRInputButtonReader';
    const create=(...args)=>s.readers.call(api,'.ctor',null,args);
    const read=(x,op,...args)=>s.readers.call(api,op,x,args);
    const blank=create();
    assert.equal(read(blank,'get_inputActionValue'),null);
    const a=create('Grab',null,true,1);
    const action=s.actions.call;
    assert.equal(read(a,'get_inputActionPerformed').name,'Grab');
    assert.equal(read(a,'get_inputActionValue').name,'Grab Value');
    assert.equal(read(a,'get_inputActionPerformed').wantsInitialStateCheck,true);
    assert.equal(read(a,'get_inputActionValue').expected,'Axis');
    const ns='InputSystem.InputAction';
    const route=(name,type,path)=>action(ns,'.ctor',null,[name,type,'<MetaAimHand>{LeftHand}/'+path]);
    read(a,'set_inputActionPerformed',route('Grab',1,'ringPressed'));
    read(a,'set_inputActionValue',route('Strength',0,'pinchStrengthRing'));
    read(a,'EnableDirectActionIfModeUsed');
    function step(strength){
        s.spatial.update(sample(1,.08,[.2,.1,strength,.2]));
        s.tick(1/30);
        const out={};
        const ok=read(a,'TryReadValue',s.ref(out,'v'));
        return [read(a,'ReadIsPerformed'),read(a,'ReadWasPerformedThisFrame'),read(a,'ReadWasCompletedThisFrame'),
            Math.round(read(a,'ReadValue')*100),ok,Math.round(out.v*100)];
    }
    assert.deepEqual(step(.82),[0,0,0,0,0,0]);
    assert.deepEqual(step(.46),[0,0,0,50,1,50]);
    assert.deepEqual(step(.12),[1,1,0,100,1,100]);
    assert.deepEqual(step(.12),[1,0,0,100,1,100]);
    assert.deepEqual(step(1),[0,0,1,0,0,0]);
    read(a,'DisableDirectActionIfModeUsed');
    assert.deepEqual(step(.17),[0,0,0,0,0,0]);
});
