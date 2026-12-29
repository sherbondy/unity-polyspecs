import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const category='Unity.Profiling.ProfilerCategory';
const recorder='Unity.Profiling.ProfilerRecorder';
const marker='Unity.Profiling.ProfilerMarker';
const meter=(measure=true)=>{
    let time=0;
    const reports=[];
    const s=polyScene({v:1,camera:1,types:{},nodes:[{id:1,camera:true}],buffers:true,pointers:true,commands:true,targets:{},values:true,
        host:{measure,sampling:true,recorders:true}},[],{
        nanos:()=>time+=1000,report:r=>reports.push(r),sync:()=>time+=125000
    });
    const call=(type,obj,name,...args)=>s.host.profile(type,name,obj,args);
    return {s,call,profile:(name,...args)=>call('Profiling.Profiler',null,name,...args),
        cat:(name,...args)=>call(category,null,name,...args),reports,advance:ns=>{time+=ns}};
};

test('Managed and native profiler catalog snapshots honor buffer length, owner and category identity',()=>{
    const {cat,profile,s,call}=meter(false);
    const n=profile('GetCategoriesCount');
    const custom=cat('.ctor','Track',4);
    assert.equal(profile('GetCategoriesCount'),n+1);
    const repeated=cat('.ctor','Track',4);
    assert.equal(cat('op_Implicit',repeated),cat('op_Implicit',custom));
    assert.equal(profile('GetCategoriesCount'),n+1);
    const native=s.buffers.make('Unity.Collections.NativeArray`1',n+1,2,null,2);
    const managed=Array(n+3).fill(null),partial=Array(2);
    profile('GetAllCategories',native);
    profile('GetAllCategories',managed);
    profile('GetAllCategories',partial);
    const seen=new Set();
    for(let i=0;i<n+1;i++){
        const a=s.buffers.get(native,i),b=managed[i];
        assert.equal(a.m_CategoryId,b.m_CategoryId);
        assert.equal(call(category,a,'get_Name'),call(category,b,'ToString'));
        seen.add(a.m_CategoryId);
    }
    assert.equal(seen.size,n+1);
    for(const [key,id] of [['Render',0],['Scripts',1],['Physics2D',33],['U2D',39],['UIToolkit',40],['PhysicsCore2D',42]]){
        assert.ok(seen.has(id));
        assert.equal(cat('op_Implicit',cat('get_'+key)),id);
    }
    assert.deepEqual(partial.map(x=>x.m_CategoryId),[0,1]);
    assert.deepEqual(managed.slice(-2),[null,null]);
    managed[0].id=65535;
    assert.equal(call(category,cat('get_Render'),'get_Name'),'Render');
    assert.throws(()=>profile('GetAllCategories',null),e=>e.$type==='System.NullReferenceException');
    assert.throws(()=>profile('SetCategoryEnabled',{m_CategoryId:65535},false),e=>e.$type==='System.ArgumentException');
    assert.equal(profile('IsCategoryEnabled',custom),1);
    profile('SetCategoryEnabled',repeated,false);
    assert.equal(profile('IsCategoryEnabled',custom),0);
    assert.equal(profile('IsCategoryEnabled',cat('get_Render')),1);
    assert.equal(meter(false).profile('IsCategoryEnabled',cat('get_Render')),1);
});

test('Stage timing isolates window peaks and counts, keeps user markers separate and sees real adapter work',()=>{
    const {cat,profile,call,s,reports,advance}=meter();
    const step=()=>{
        s.tick(1/30);
        advance(40000000);
    };
    const sync=call(recorder,null,'StartNew',cat('get_Render'),'PolySpecs.SceneSync',128);
    const section=call(marker,null,'.ctor',cat('get_Scripts'),'Scene.Move');
    step();
    for(let i=0;i<25;i++){
        const scope=call(marker,section,'Auto');
        advance(i===10?3200000:3000);
        call(marker+'+AutoScope',scope,'Dispose');
        step();
    }
    assert.equal(reports.length,1);
    const r=reports[0];
    assert.equal(r.count,25);
    assert.deepEqual(Array.from(r.samples,a=>[a.name,a.calls,a.peak]),[['Scene.Move',25,3201000]]);
    const render=r.stages.find(a=>a.name==='Render');
    assert.equal(render.calls,r.count);
    assert.equal(render.peak,126000);
    assert.equal(render.ns,r.count*126000);
    assert.ok(r.stages.some(a=>a.name==='Update'));
    assert.equal(call(recorder,sync,'get_LastValue'),126000);
    profile('SetCategoryEnabled',cat('get_Render'),false);
    for(let i=0;i<25;i++)step();
    assert.equal(reports.length,2);
    assert.ok(!reports[1].stages.some(a=>a.name==='Render'));
    assert.equal(reports[1].samples.length,0);
    // The per-frame summary is filtered, but explicit meters are subscribed.
    assert.equal(call(recorder,sync,'get_LastValue'),126000);
    profile('SetCategoryEnabled',cat('get_Render'),true);
    step();
    assert.equal(call(recorder,sync,'get_LastValue'),126000);
});

test('Recorder-only builds collect requested markers without reporting full frame profiles',()=>{
    const {s,reports,call,cat,advance}=meter(false);
    const action=call(marker,null,'.ctor',cat('get_Input'),'Pad.Sample');
    const sampler=call(recorder,null,'StartNew',action,32);
    for(let i=0;i<32;i++){
        call(marker,action,'Begin');
        advance((1+i)*100);
        call(marker,action,'End');
        s.tick(1/30);
        advance(41000000);
    }
    assert.equal(reports.length,0);
    assert.equal(call(recorder,sampler,'get_Count'),32);
    assert.equal(call(recorder,sampler,'get_LastValue'),4200);
    assert.equal(call(recorder,sampler,'GetSample',0).value,1100);
    call(recorder,sampler,'Dispose');
    assert.equal(call(recorder,sampler,'get_Valid'),0);
});

test('Submitting a recorded command twice measures two windows and keeps inline and queued scopes independent',()=>{
    const {cat,s,call,advance}=meter(false);
    const cmd=(x,name,...args)=>s.commands.call('Rendering.CommandBuffer',name,x,args);
    const stream=cmd(null,'.ctor');
    const ink=call(marker,null,'.ctor',cat('get_Render'),'Offscreen',256);
    const inline=call(marker,null,'.ctor','Immediate');
    const custom=call('Profiling.CustomSampler',null,'Create','Offscreen.Child',false);
    assert.ok(call(marker,ink,'get_Handle')>0);
    const frames=[ink,custom,inline].map(x=>call(recorder,null,'StartNew',x,8));
    cmd(stream,'BeginSample',ink,null);
    cmd(stream,'BeginSample',custom);
    cmd(stream,'EndSample',custom);
    cmd(stream,'EndSample',ink);
    advance(96000000);
    for(const r of frames)assert.equal(call(recorder,r,'get_CurrentValue'),0);
    call(marker,inline,'Begin');
    s.commands.execute(stream);
    s.commands.execute(stream);
    call(marker,inline,'End');
    cmd(stream,'Clear');
    s.commands.execute(stream);
    s.host.meters.finish(12000);
    assert.deepEqual(frames.map(x=>call(recorder,x,'GetSample',0).count),[2,2,1]);
    assert.deepEqual(frames.map(x=>call(recorder,x,'get_LastValue')),[6000,2000,9000]);
    cmd(stream,'BeginSample','Split');
    s.commands.execute(stream);
    const split=call(recorder,null,'StartNew',cat('get_Render'),'Split',10);
    // Recording more commands does not close an already submitted scope.
    cmd(stream,'Clear');
    advance(44000);
    cmd(stream,'EndSample','Split');
    s.commands.execute(stream);
    s.host.meters.finish(60000);
    assert.equal(call(recorder,split,'get_LastValue'),45000);
    assert.throws(()=>s.commands.execute(stream),e=>e.$type==='System.InvalidOperationException');
    s.release(split);
    assert.equal(call(recorder,split,'get_Valid'),0);
});

test('Profiler marker names and samples use bounded UTF-16 and 24-byte native storage',()=>{
    const {cat,s,call,advance}=meter(false);
    const p=s.pointers;
    const label='Métrique\u2606';
    const name=p.stack(2*label.length);
    for(let i=0;i<label.length;i++)p.store(p.add(name,2*i),'UInt16',label.charCodeAt(i));
    const input=cat('get_Input');
    const a=call(marker,null,'.ctor',input,name,label.length,2);
    const b=call(marker,null,'.ctor',input,label);
    assert.equal(a.label,label);
    assert.equal(call(marker,a,'get_Handle'),call(marker,b,'get_Handle'));
    const r=call(recorder,null,'.ctor',input,name,label.length,3,25);
    for(let n=1;n<=3;n++){
        for(let i=0;i<n;i++){
            call(marker,a,'Begin');advance(n*100);call(marker,a,'End');
        }
        s.host.meters.finish(9000);
    }
    const result=p.stack(3*24);
    assert.throws(()=>call(recorder,r,'CopyTo',p.add(result,1),3,true));
    assert.equal(call(recorder,r,'get_Count'),3);
    assert.equal(call(recorder,r,'CopyTo',result,3,true),3);
    assert.equal(call(recorder,r,'get_Count'),0);
    for(let n=1;n<=3;n++){
        const entry=p.add(result,24*(n-1));
        assert.equal(p.load(entry,'Int64'),n*(1000+n*100));
        assert.equal(p.load(p.add(entry,8),'Int64'),n);
        assert.equal(p.load(p.add(entry,16),'Int64'),0);
    }
    assert.throws(()=>call(marker,null,'.ctor',name,label.length+1));
});

test('Explicit recorder windows survive category masking and expose occupied slots across a wrap',()=>{
    const {cat,profile,s,call}=meter(false);
    const group=cat('.ctor','Chunk',4);
    const region=call(marker,null,'.ctor',group,'Chunk.Work');
    const r=call(recorder,null,'StartNew',region,4);
    for(const n of [1,2,3,1,2]){
        if(n===3)profile('SetCategoryEnabled',group,false);
        for(let i=0;i<n;i++){
            call(marker,region,'Begin');call(marker,region,'End');
        }
        s.host.meters.finish(9000);
    }
    call(recorder,r,'Stop');
    assert.equal(profile('IsCategoryEnabled',group),0);
    assert.equal(call(recorder,r,'get_Count'),2);
    assert.equal(call(recorder,r,'get_WrappedAround'),1);
    const rows=[];
    call(recorder,r,'CopyTo',rows,false);
    assert.deepEqual(rows.map(x=>x.count),[2,0,3,1]);
    assert.deepEqual(Array.from(call(recorder,r,'ToArray'),x=>x.count),[2,0,3,1]);
    const p=s.pointers,buf=p.stack(96);
    assert.equal(call(recorder,r,'CopyTo',buf,4,true),4);
    assert.deepEqual([0,1,2,3].map(i=>p.load(p.add(buf,i*24+8),'Int64')),[2,0,3,1]);
    assert.equal(call(recorder,r,'get_Count'),0);
    assert.equal(call(recorder,r,'get_WrappedAround'),0);
});
