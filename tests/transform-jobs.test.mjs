import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath();
function scene(callback){
    const doc={v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],jobs:true,transformJobs:true,values:true,
        nodes:[{id:1,name:'Root',p:[1,0,0]},{id:2,name:'Tip',parent:1,p:[2,0,0]},{id:3,name:'Other',p:[4,0,0]}]};
    const s=polyScene(doc,[(r,[job,index,t])=>callback(index,(name,...args)=>r.transformJobs.access(name,t,args),t,job)],{});
    const [a,b,c]=[1,2,3].map(i=>s.component(s.map[i],'Transform'));
    const array=(owner,name,...args)=>s.transformJobs.array(name,owner,args);
    const make=input=>array(null,'.ctor',input,-1);
    const schedule=(name,list,job={},batch=1)=>s.transformJobs.run('IJobParallelForTransform',name,0,[job,list,batch]);
    return {s,a,b,c,array,make,schedule};
}
test('transform arrays share ownership and accept Transform instance IDs',()=>{
    const {s,a,b,c,make,array}=scene();
    const list=make(0),copy=M.copy(list),next=(name,...args)=>array(copy,name,...args);
    const id=s.call('Object','GetInstanceID',b,[]);
    next('Add',a);next('Add',id);next('Add',c);
    assert.equal(array(list,'get_length'),3);
    assert.equal(array(list,'get_capacity'),6);
    assert.equal(next('get_Item',1),b);
    next('RemoveAtSwapBack',1);
    assert.equal(next('get_Item',1),c);
    next('set_Item',1,b);next('Add',0);
    assert.equal(next('get_Item',2),null);
    s.dispose(b.$node);
    assert.equal(next('get_Item',1),null);
    next('Add',id);
    assert.equal(next('get_Item',3),null);
    next('set_capacity',7);
    next('SetTransforms',[a,b,c,null,a,b,c,null,a]);
    assert.equal(next('get_capacity'),18);
    assert.equal(next('get_Item',1),null);
    assert.throws(()=>next('set_capacity',1),/Capacity/);
    assert.throws(()=>next('RemoveAtSwapBack',-1),/index/i);
    assert.throws(()=>next('get_Item',9),/index/i);
    assert.throws(()=>make(1_000_001),/capacity/);
    s.release(list);
    assert.equal(next('get_isCreated'),0);
    assert.throws(()=>next('get_length'),/disposed/);
});
test('write jobs skip missing transforms, use hierarchy order and preserve the input index',()=>{
    const indices=[];
    let access,retained;
    const {s,a,b,c,schedule,make}=scene((index,call,view,job)=>{
        indices.push(index);
        retained=call;access=view;
        assert.equal(call('get_isValid'),1);
        call('set_localPosition',M.v(index+job.start,1,0));
    });
    const list=make([b,c,null,a]);
    s.dispose(c.$node);
    const h=schedule('ScheduleByRef',list,{$type:'Shift',$struct:true,start:3});
    assert.deepEqual(indices,[3,0]);
    assert.equal(s.world(b.$node).p.x,9);
    assert.equal(s.jobs.handle('get_IsCompleted',h,[]),1);
    assert.equal(retained('get_isValid'),0);
    assert.throws(()=>retained('get_position'),/invalid/);
    assert.equal(s.transformJobs.access('get_isValid',access,[]),0);
});
test('read-only schedules visit holes, reject writes and invalidate views after failures',()=>{
    let retained;
    const valid=[];
    const {a,b,schedule,make,array}=scene((i,call)=>{
        valid.push([i,call('get_isValid')]);
        if(i===1)assert.throws(()=>call('get_localPosition'),/invalid/);
        else assert.throws(()=>call('SetPositionAndRotation',M.v(),M.q()),/read-only/);
        if(i===2){retained=call;throw Error('stop')}
    });
    const list=make([a,null,b]);
    assert.throws(()=>schedule('ScheduleReadOnly',list,{},0),/positive/);
    assert.throws(()=>schedule('RunReadOnlyByRef',list),/stop/);
    assert.deepEqual(valid,[[0,1],[1,0],[2,1]]);
    assert.equal(retained('get_isValid'),0);
    array(list,'SetTransforms',[]);
    assert.equal(schedule('RunReadOnly',list),undefined);
});
test('a running transform job cannot resize or dispose its transform array',()=>{
    const {a,schedule,make,array}=scene(()=>{
        assert.throws(()=>array(list,'Add',a),/while iterating/);
        assert.throws(()=>array(list,'Dispose'),/while iterating/);
        assert.throws(()=>schedule('Schedule',list),/in use/);
    });
    const list=make([a]);
    schedule('Schedule',list);
    assert.equal(array(list,'get_length'),1);
    array(list,'Dispose');
});
