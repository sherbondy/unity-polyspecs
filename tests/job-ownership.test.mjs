import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const array='Unity.Collections.NativeArray`1';
function fixture(execute) {
    const s=polyScene({v:1,nodes:[],jobs:true,buffers:true,jobProducers:true,pointers:true,memoryViews:true,
        types:{$jobFields:{Task:{input:'release',worker:'index'},Scratch:{labels:'release',slot:'index'}}}},[execute]);
    const values=()=>s.buffers.make(array,3,3,0,4);
    const task={$struct:true,$type:'Task',input:values(),worker:-1,result:values(),
        scratch:{$struct:true,$type:'Scratch',labels:values(),slot:-1}};
    return {s,task,values};
}

test('NativeSetThreadIndex is local to the job copy and owned arrays are released after the final iteration',()=>{
    for(const mode of ['Schedule','Run','ScheduleByRef','RunByRef']){
        const {s,task}=fixture((scene,[job,i])=>{
            assert.equal(job.worker,0);
            assert.equal(job.scratch.slot,0);
            scene.buffers.put(job.result,i,scene.buffers.get(job.input,i)+scene.buffers.get(job.scratch.labels,i));
        });
        for(let i=0;i<3;i++){
            s.buffers.put(task.input,i,i+1);
            s.buffers.put(task.scratch.labels,i,10*i);
        }
        const arg=mode.endsWith('ByRef')?s.ref({task},'task'):task;
        s.jobs.run('IJobParallelFor',mode,0,[arg,3,1]);
        assert.equal(task.worker,-1);
        assert.equal(task.scratch.slot,-1);
        assert.throws(()=>s.buffers.get(task.input,0),/disposed/);
        assert.throws(()=>s.buffers.get(task.scratch.labels,0),/disposed/);
        assert.deepEqual(Array.from(s.buffers.toArray(task.result)),[1,12,23]);
    }
});

test('A valid empty job releases storage, while rejected schedules leave it with the caller',()=>{
    const {s,task}=fixture(()=>assert.fail('empty'));
    const ok=task.scratch.labels;
    const queue=()=>s.jobs.run('IJobParallelFor','Schedule',0,[task,0,1]);
    assert.throws(()=>s.jobs.run('IJobParallelFor','Schedule',0,[task,2,0]),/batch/);
    task.scratch.labels=task.input;
    assert.throws(queue,/twice/);
    task.scratch.labels=s.buffers.call(array,'GetSubArray',ok,[1,1]);
    assert.throws(queue,/Invalid job/);
    task.scratch.labels=ok;
    assert.equal(s.buffers.get(task.input,0),0);
    assert.equal(s.buffers.get(ok,1),0);
    queue();
    assert.equal(task.input.block.live,false);
    assert.equal(ok.block.live,false);
});

test('Unwinding retires only the allocations transferred at schedule time',()=>{
    const {s,task,values}=fixture((scene,[job])=>{
        job.input=other;
        job.scratch.labels=other;
        throw Error('failed command');
    });
    const other=values();
    assert.throws(()=>s.jobs.run('IJob','Run',0,[task]),/failed command/);
    assert.equal(s.executingJob??false,false);
    assert.equal(task.input.block.live,false);
    assert.equal(task.scratch.labels.block.live,false);
    assert.equal(other.block.live,true);
    assert.equal(task.result.block.live,true);
});

test('Custom job producers observe the same worker slot and allocation lifetime',()=>{
    let calls=0;
    const {s,task}=fixture((scene,[data])=>{
        const job=scene.get(data).work;
        assert.equal(job.worker,0);
        assert.equal(job.scratch.slot,0);
        assert.equal(job.input.block.live,true);
        calls++;
    });
    const op=(method,...args)=>s.jobProducers.call(method,null,args);
    const registration=s.jobProducers.call('CreateJobReflectionData',null,['Frame','Task',{id:0,args:5}],2);
    const source={frame:{$struct:true,$type:'Frame',work:task}};
    const address=s.pointers.opaque(s.ref(source,'frame'),'Frame');
    op('Schedule',op('.ctor',address,registration,s.jobs.done(0),1));
    assert.equal(calls,1);
    assert.equal(task.input.block.live,false);
    assert.equal(task.scratch.labels.block.live,false);
    assert.equal(task.worker,-1);
});
