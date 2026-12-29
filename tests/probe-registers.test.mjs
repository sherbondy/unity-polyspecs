import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyForward,polyMath,play,loadExample} from '../tools/runtime.mjs';
const m=polyMath(),{q,ar}=m;
const identity={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};
function demo(){
    const {doc,program}=loadExample('../Validation/Fixtures/batch');
    doc.harmonics=true;
    const s=play(null,new Map(),{},{doc,program}).state;
    s.tick(1/60);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    const api=(name,...args)=>s.call('MaterialPropertyBlock',name,block,args);
    const p=s.find('Probe').scripts[0];
    const draw=usage=>{
        s.commands.begin();
        s.call('Graphics','DrawMeshInstanced',null,[p.mesh,0,p.paint,p.instances,2,block,0,false,0,null,usage]);
        return s.commands.draws;
    };
    return {s,block,api,draw};
}
const sh='CopySHCoefficientArraysFrom',mask='CopyProbeOcclusionArrayFrom';
const probe=(s,x)=>s.harmonics.empty(Array.from({length:27},(_,i)=>x+i));
test('property blocks expose Unity SH register order, partial overwrites and detached occlusion values',()=>{
    const {s,api,draw}=demo();
    const a=probe(s,1),b=probe(s,101),source=[q(.25,.5,.75,1),q(.5,.75,1,0)];
    api(sh,[a,b]);api(mask,source);
    const read=(key,i=0)=>Array.from(ar(api('GetVectorArray','unity_'+key)[i]));
    assert.deepEqual(read('SHAr'),[4,2,3,-6]);
    assert.deepEqual(read('SHBg'),[14,15,48,17]);
    assert.deepEqual(read('SHC',1),[109,118,127,1]);
    const prior=draw(4)[0].block;
    api(sh,[a,b],1,0,1);api(mask,source,1,0,1);
    source[1].x=0;b.shr3=0;
    assert.deepEqual(read('SHAr'),[104,102,103,-6]);
    assert.deepEqual(read('SHAr',1),[104,102,103,-6]);
    assert.deepEqual(read('ProbesOcclusion'),[.5,.75,1,0]);
    assert.equal(prior['@unity_SHAr'].x,4);
    assert.equal(prior['@unity_ProbesOcclusion'].x,.25);
    for(const fn of [sh,mask]){
        assert.throws(()=>api(fn,null));
        for(const [from,to,count] of [[-1,0,1],[0,-1,1],[0,0,-1],[0,1,2]])
            assert.throws(()=>api(fn,[a],from,to,count));
    }
    api('Clear');assert.ok(api('get_isEmpty'));
});
test('CustomProvided binds per-instance SH, reflection and mixed light masking with a clean pooled fallback',()=>{
    const {s,api,draw}=demo();
    api(sh,[probe(s,1),probe(s,101)]);
    api(mask,[q(.25,.5,.75,1),q(.5,.75,1,0)]);
    const sky=Array.from({length:7},()=>[.1,.2,.3,.4]);
    const frame=polyForward(m,{limit:1,sky},q),pass={},item={};
    const scene=polyScene({v:1,nodes:[{id:1,light:{type:'Directional',intensity:1,
        color:[1,1,1,1],bakingOutput:{lightmapBakeType:1,occlusionMaskChannel:1}}}]},[]);
    const show=n=>{frame.begin(scene,identity);frame.apply(scene,item,pass,n,!item.probe,null,null,n.parts[0])};
    const slots=draw(4);
    show(slots[0]);
    const power=pass.power0.x;
    assert.ok(power>0);
    assert.deepEqual(Array.from(ar(pass.sky3)),[5,8,6,9]);
    assert.deepEqual(Array.from(ar(pass.sky6)),[21,48,75,.4]);
    show(slots[1]);
    assert.deepEqual(Array.from(ar(pass.sky3)),[105,108,106,109]);
    assert.equal(pass.power0.x,power*1.5);
    api('Clear');show(draw(4)[0]);
    assert.deepEqual(Array.from(ar(pass.sky0)),[0,0,0,0]);
    assert.equal(pass.power0.x,power*2);
    show(draw(0)[0]);
    assert.deepEqual(Array.from(ar(pass.sky0)),sky[0]);
});
