import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v,v2,q}=polyMath();
const near=(a,b)=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.0001,
    JSON.stringify([a,b]));
function setup(){
    const s=polyScene({v:1,layout:true,ui:true,nodes:[
        {id:1,name:'Frame',rect:[-110,-70,220,140],ui:{size:[220,140]}},
        {id:2,name:'Card',parent:1,rect:[-40,-15,80,30],ui:{size:[80,30]}},
        {id:3,name:'Chip',parent:2,rect:[-4,-3,8,6],ui:{size:[8,6]}}
    ]},[]);
    const frame=s.map[1],card=s.map[2],chip=s.map[3],ref=frame.components.Transform;
    const run=(method,...args)=>s.call('RectTransform',method,card.components.Transform,args);
    const corners=()=>{const four=Array(4);run('GetWorldCorners',four);return four};
    return {s,frame,card,chip,ref,run,corners};
}
test('Pivot adjustment keeps the corners stationary under a nested rotated and scaled parent',()=>{
    const {s,frame,card,chip,run,corners}=setup();
    frame.q=q(.5,0,0,Math.sqrt(.75));
    frame.s=v(.2,.1,.01);
    card.p=v(-10,6,3);
    card.q=q(0,0,.5,Math.sqrt(.75));card.s=v(1.25,.65,1);
    chip.p=v(1,2,0);
    const before=corners(),mark=s.unityProject(chip,v());
    run('SetPivotWithCounterAdjust',v2(.15,.8),true);
    before.forEach((p,i)=>near(p,corners()[i]));
    near(mark,s.unityProject(chip,v()));
});
test('Fitting a child uses the oriented parent plane even on a rotated world canvas',()=>{
    const {frame,card,ref,run}=setup();
    frame.q=q(.5,0,0,Math.sqrt(.75));frame.s=v(.01,.01,.01);
    card.p=v(-180,100,0);
    assert.equal(run('IsCoplanarWith',ref),1);
    run('TryFitInsideCoplanarRectTransform',ref,false);
    near(card.p,v(-70,55,0));
    run('set_sizeDelta',v2(260,30));
    const p={...card.p};
    run('TryFitInsideCoplanarRectTransform',ref,false);
    near(card.p,p);
    run('TryFitInsideCoplanarRectTransform',ref,true);
    near(card.p,v(0,55,0));
    near(card.s,v(1,1,1));
    assert.ok(Math.abs(card.rect[2]-220)<.0001);
    assert.ok(Math.abs(card.rect[3]-30*220/260)<.0001);
    const size=run('get_sizeDelta');
    assert.ok(Math.abs(size.x-card.rect[2])<.0001&&Math.abs(size.y-card.rect[3])<.0001);
    assert.equal(run('TryFitInsideCoplanarRectTransform',ref,true),1);
    card.p=v(12,-7,2);
    assert.equal(run('IsCoplanarWith',ref),0);
    run('TryFitInsideCoplanarRectTransform',ref,true);
    near(card.p,v(12,-7,2));
    assert.throws(()=>run('TryFitInsideCoplanarRectTransform',null,true));
});
test('Dimension changes notify the parent only on request, and remove the listener before re-entry',()=>{
    const {s,frame,card,ref,run}=setup();
    let received=0;
    frame.scripts=[{$awake:true}];
    s.invoke=(c,event)=>{if(event==='OnChildRectTransformDimensionsChange')received++};
    run('set_sizeDelta',v2(10,9));
    assert.equal(received,0);
    s.call('RectTransform','set_sendChildDimensionsChange',ref,[true]);
    run('set_sizeDelta',v2(42,30));run('set_sizeDelta',v2(42,30));
    assert.equal(received,1);
    const ctrl={$enabled:true,$node:frame};
    s.layout.own(ctrl,card);
    assert.equal(run('get_drivenByObject'),ctrl);
    s.layout.controller(ctrl,false);
    assert.equal(run('get_drivenByObject'),null);
    const listener={$nativeDelegate:target=>{
        assert.equal(target,card.components.Transform);
        received++;
        s.call('RectTransform','remove_reapplyDrivenProperties',null,[listener]);
    }};
    s.call('RectTransform','add_reapplyDrivenProperties',null,[listener]);
    s.layout.reapply(card);
    s.layout.reapply(card);
    assert.equal(received,2);
});
