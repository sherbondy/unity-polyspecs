import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

test('Array and particle job schedules match 182 Play Mode observations at 60 Hz and timing-adjusted rates',()=>{
    const path='../Validation/Fixtures/jobs';
    const values=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    assert.deepEqual([values.array.length,values.particles.length],[104,78]);
    for(const hz of [15,30,60,90,120]){
        const app=play(path);
        app.tick(1,1/hz);
        const array=app.script('JobProbe'),particles=app.script('ParticleJobProbe');
        assert.equal(particles.stage,2);
        app.tick(2,1/hz);
        assert.equal(particles.stage,3);
        for(const [probe,ref] of [[array,values.array],[particles,values.particles]]){
            assert.equal(probe.used,ref.length);
            ref.forEach((value,i)=>{
                const adjust=probe===particles&&i<51&&i%10===3?(1/hz-1/60)*25:0;
                assert(Math.abs(value+adjust-probe.facts[i])<5e-5,probe.$type+' at '+hz+' Hz, observation '+i);
            });
        }
        assert.equal(particles.capture.block,null);
        assert.deepEqual(app.logs,[]);
    }
});

test('Jobs run in issue order, copy their input structs, and expose distinct handles',()=>{
    const xs=[];
    const app=polyScene({v:1,nodes:[],jobs:true},[
        (s,[data,i])=>{data.writes++;xs.push([i,data.writes])}
    ]);
    const zero=()=>app.zero('Unity.Jobs.JobHandle');
    const source={$struct:true,writes:0};
    const a=app.jobs.run('IJobParallelFor','Schedule',0,[source,4,2,zero()]);
    const b=app.jobs.run('IJobFor','Schedule',0,[source,2,a]);
    assert.equal(source.writes,0);
    assert.deepEqual(xs.map(x=>x[0]),[0,1,2,3,0,1]);
    assert.equal(app.jobs.handle('op_Inequality',null,[a,b]),1);
    app.jobs.handle('Complete',b,[]);
    assert.equal(app.jobs.handle('Equals',b,[zero()]),1);
    assert.throws(()=>app.jobs.run('IJobParallelFor','Schedule',0,[source,2,0,zero()]),/batch size/);
    assert.throws(()=>app.jobs.run('IJobFor','Schedule',0,[source,-2,zero()]),/array length/);
    assert.equal(polyScene({v:1,nodes:[]},[]).jobs,undefined);
});

test('Particle batches share write channels, preserve unaffected attributes and invalidate escaped views',()=>{
    let borrowed;
    const widths=[];
    const app=polyScene({v:1,nodes:[],buffers:true,jobs:true,particleJobs:true},[
        (s,[job,data,first,n])=>{
            const args=['ParticleSystemJobs.ParticleSystemJobData','get_positions',data,[]];
            borrowed=s.particleJobs.member(...args).x;
            widths.push([first,n]);
            for(let i=first;i<first+n;i++)s.buffers.call(borrowed.$type,'set_Item',borrowed,[i,10+i]);
            assert.equal(s.buffers.call(borrowed.$type,'get_Item',s.particleJobs.member(...args).x,[first]),10+first);
        }
    ]);
    const items=Array.from({length:5},()=>({p:app.v(0,5,1),width:3}));
    const emitter={$node:{fx:{items}}};
    app.particleJobs.run('IJobParticleSystemParallelForBatch','ScheduleBatch',0,[{},emitter,2]);
    assert.deepEqual(widths,[[0,2],[2,2],[4,1]]);
    items.forEach((p,i)=>assert.deepEqual([p.p.x,p.p.y,p.width],[10+i,5,3]));
    assert.throws(()=>app.buffers.toArray(borrowed),/disposed/);
});

test('Zero-duration startup ticks leave particle jobs pending until the first simulation step',()=>{
    const path='../Validation/Fixtures/jobs';
    for(const delay of [0,1,4]){
        const app=play(path),probe=app.script('ParticleJobProbe');
        for(let i=0;i<delay;i++){
            app.tick(1,0);
            assert.equal(probe.stage,1);
            assert.equal(app.state.time.time,0);
        }
        app.tick(1,1/60);
        assert.equal(probe.stage,2);
        app.tick(2,1/60);
        assert.equal(probe.stage,3);
        const original=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url))).particles;
        assert.equal(probe.used,original.length);
        original.forEach((v,i)=>assert(Math.abs(probe.facts[i]-v)<5e-5,'Delay '+delay+', observation '+i));
        assert.deepEqual(app.logs,[]);
    }
});

test('player-generated job startup and three collection producers run in a normal player assembly',()=>{
    const app=play('../Validation/Fixtures/producers');
    const s=app.state;
    assert(s.doc.symbols.some(x=>x.endsWith('.CreateJobReflectionData')));
    for(const job of ['Map','Paint','Keep'])assert(s.doc.symbols.includes('ProducersTrial+'+job+'.Execute'));
    app.tick(3);
    const probe=app.script('ProducersTrial');
    assert.equal(probe.checks,82);assert(probe.complete);
    assert.equal(probe.failure,null);
    assert.deepEqual(app.logs,[]);
});

test('deferred views resolve storage after growth and stay empty outside the executing job',()=>{
    const type='Unity.Collections.NativeList'+String.fromCharCode(96)+'1';
    const values=[];
    const s=polyScene({v:1,nodes:[],jobs:true,buffers:true},[
        (s,[{data},i])=>values.push([s.buffers.count(data),s.buffers.get(data,i)])
    ]);
    const list=s.buffers.make(type,1,3,0,4);
    const call=(name,...args)=>s.buffers.call(type,name,list,args);
    const stale=call('AsArray'),data=call('AsDeferredJobArray');
    for(let i=0;i<39;i++)call('Add',i*3);
    assert.throws(()=>s.buffers.check(stale),/stale view/);
    assert.equal(s.buffers.count(data),0);
    assert.throws(()=>s.buffers.get(data,0),/outside/);
    const execute=()=>s.jobs.run('IJobParallelForDefer','ScheduleByRef',0,[{$struct:true,data},list,3]);
    execute();
    assert.deepEqual(values,Array.from({length:39},(_,i)=>[39,3*i]));
    assert.equal(s.buffers.count(data),0);
    call('Clear');execute();
    assert.equal(values.length,39);
    s.buffers.dispose(list);
    assert.throws(execute,/disposed/);
});

test('job initialization drains nested registrations once and continues after a managed exception',()=>{
    const visits=[],warnings=[];
    const s=polyScene({v:1,nodes:[],jobs:true},[
        s=>{visits.push('first');s.jobs.init('AddEarlyInitFunction',[{id:2}])},
        s=>{visits.push('second');throw s.exception('invalid producer')},
        ()=>visits.push('next')
    ],{log:m=>warnings.push(m)});
    for(const id of [0,1])s.jobs.init('AddEarlyInitFunction',[{id}]);
    for(let i=0;i<2;i++)s.jobs.init('FlushEarlyInits',[]);
    assert.deepEqual(visits,['first','second','next']);
    assert.equal(warnings.length,1);
    assert.match(warnings[0],/^Job initializer: .*invalid producer$/);
});

test('the Simulator observer samples the actual first scheduled particle step and rejects corrupted output',()=>{
    const path='../Validation/Fixtures/jobs';
    const jobsReference=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    const source=readFileSync('Validation/Interop/JobTrace.js','utf8');
    for(const delay of [0,1,4])for(const dt of [1/60,.271162264,1/120])for(const fault of [-1,3,21]){
        const app=play(path);
        const messages=[];
        const observe=runInNewContext(source+'\npolyExtension.beforeTick',{print:x=>messages.push(x),jobsReference});
        for(let i=0;i<delay;i++){observe(app.state);app.tick(1,0)}
        observe(app.state);
        app.tick(1,dt);observe(app.state);
        assert.equal(app.script('ParticleJobProbe').stage,2);
        app.tick(1,1/72);
        assert.equal(app.script('ParticleJobProbe').stage,3);
        if(fault>=0){
            app.script('ParticleJobProbe').facts[fault]+=.001;
            assert.throws(()=>observe(app.state),/ParticleJobProbe .* expected/);
            assert.equal(messages.length,0);
        }else{
            observe(app.state);observe(app.state);
            assert.equal(messages.length,1);
            assert.match(messages[0],/182 job observations .* PASS$/);
        }
    }
});
