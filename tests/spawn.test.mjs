import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/spawn';
test('Unity-generated program matches every Play Mode object and asset lifecycle observation',()=>{
    const ref=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    assert.deepEqual(ref.offsets,[127,185,199,211]);
    assert.equal(ref.values.length,211);
    for(const hz of [15,30,60,90,120]){
        const app=play(path),probe=app.script('SpawnProbe');
        for(const boundary of ref.offsets){
            app.tick(1,1/hz);
            assert.equal(probe.used,boundary);
            assert.deepEqual(Array.from(probe.values).slice(0,boundary),ref.values.slice(0,boundary));
        }
        assert.deepEqual(Array.from(probe.offsets),ref.offsets);
        assert.equal(app.state.nodes.length,2);
        assert.equal(app.state.physical.size,0);
        assert.deepEqual(app.logs,[]);
    }
});

function factory(program,node={},metadata={}){
    const types={Widget:{$fields:['data','peer'],...metadata},
        $factory:{Widget:{kind:'script'},BoxCollider:'native'},
        $bases:{Widget:['Component','Behaviour','MonoBehaviour','IWidget']}};
    const s=polyScene({v:1,nodes:[{id:1,name:'Root',...node}],types},program);
    const root=s.map[1],go=root.components.GameObject;
    const add=()=>s.call('GameObject','AddComponent',go,['Widget']);
    const get=()=>s.call('GameObject','GetComponents',go,[],'Widget');
    const alive=o=>s.call('Object','op_Implicit',null,[o]);
    const destroy=(o,now=false,time=0)=>s.call('Object',now?'DestroyImmediate':'Destroy',null,[o,time]);
    return {s,root,go,get,add,alive,destroy};
}

test('A queued component disables immediately, compares alive until the boundary, then unlinks once',()=>{
    const trace=[];
    const {s,root,go,add,get,alive,destroy}=factory(['enable','disable','destroy','late'].map(label=>()=>trace.push(label)),{},
        {OnEnable:0,OnDisable:1,OnDestroy:2,LateUpdate:3});
    const a=add(),b=add();
    destroy(a);destroy(a);
    assert.equal(alive(a),1);
    assert.equal(s.component(root,'Widget'),a);
    assert.equal(get().length,2);
    s.tick(.02);
    assert.deepEqual(trace,['enable','enable','disable','destroy','late']);
    assert.equal(alive(a),0);
    assert.equal(s.component(root,'Widget'),b);
    assert.equal(s.component(root,'IWidget'),b);
    assert.equal(get().length,1);
    destroy(a,true);destroy(b,true);
    assert.equal(alive(go),1);
    assert.equal(s.component(root,'Widget'),null);
    assert.equal(alive(b),0);
    assert.equal(get().length,0);
    assert.deepEqual(trace.slice(4),['late','disable','destroy']);
});

test('Delayed destruction follows scaled time and is harmless if the target was removed earlier',()=>{
    const trace=[];
    const {s,add,alive,destroy}=factory([()=>trace.push('destroy')],{},{OnDestroy:0});
    const a=add(),b=add();
    destroy(a,false,.05);destroy(b,false,.05);
    destroy(b,true);
    s.time.timeScale=0;
    s.tick(1);assert.equal(alive(a),1);
    s.time.timeScale=.5;
    s.tick(.08);assert.equal(alive(a),1);
    s.tick(.04);assert.equal(alive(a),0);
    assert.deepEqual(trace,['destroy','destroy']);
});

test('Live clones keep repeated authored components distinct and remap serialized fields and persistent listeners',()=>{
    const record={type:'Widget',enabled:true,fields:{data:[1,2],peer:{$id:1,kind:'Widget',$ordinal:1}}};
    const {s,get,go}=factory([],{scripts:[record,record]});
    const [a,b]=get();
    assert.equal(a.peer,b);
    b.data={signals:{Invoke:[{receiver:a,id:2,persistent:true},{receiver:b,id:3}]},key:'Invoke'};
    a.data[0]=7;
    const second=s.call('Object','Instantiate',null,[b]);
    const first=s.component(second.$node,'Widget');
    assert.notEqual(first,second);
    assert.equal(first.peer,second);
    assert.equal(second.peer,second);
    assert.equal(first.data[0],7);assert.notEqual(first.data,a.data);
    assert.equal(second.data.signals.Invoke.length,1);
    assert.equal(second.data.signals.Invoke[0].receiver,first);
    assert.equal(s.component(go.$node,'Widget'),a);
});

test('Adding a script from Update cannot re-enter the current phase, even at default execution order',()=>{
    const trace=[];
    const {s,add}=factory([
        (_, [self])=>{trace.push(self===first?'first':'second');if(trace.length===1)add()},
        ()=>trace.push('late')
    ],{},{Update:0,LateUpdate:1});
    const first=add();s.tick(.01);
    assert.deepEqual(trace,['first','late','late']);
    s.tick(.01);assert.deepEqual(trace.slice(3),['first','second','late','late']);
});

test('Messages can remove a receiver without skipping its sibling and can reach disabled behaviours',()=>{
    const trace=[];
    const {s,add,go,alive,destroy}=factory([
        (_, [self,x])=>{trace.push(x);destroy(self,true)}
    ],{},{$send:{Take:[0,1]}});
    const a=add(),b=add();
    s.call('Behaviour','set_enabled',b,[false]);
    s.call('GameObject','SendMessage',go,['Take',9]);
    assert.deepEqual(trace,[9,9]);
    assert.equal(alive(a),0);assert.equal(alive(b),0);assert.equal(alive(go),1);
    assert.throws(()=>s.call('GameObject','AddComponent',go,['NoSuchType']),/not included/);
    assert.throws(()=>s.call('ScriptableObject','CreateInstance',null,['Widget']),/Unregistered/);
});

test('Unactivated scripts skip destruction callbacks and disallowed siblings cannot duplicate their dependency',()=>{
    const trace=[];
    const {s,root,go,add,destroy}=factory([()=>trace.push('destroy')],{active:false},{OnDestroy:0});
    Object.assign(s.doc.types.$factory.Widget,{one:'IWidget',needs:['BoxCollider']});
    const a=add();assert(a);assert.equal(add(),null);
    assert.equal(root.shapes.length,1);destroy(a,true);
    assert.equal(add().$node,root);assert.equal(root.shapes.length,1);
    destroy(go,true);s.tick(.016);
    assert.equal(s.nodes.length,0);assert.deepEqual(trace,[]);
});

test('RequireComponent alone selects Box2D and a disabled script still receives trigger callbacks',()=>{
    const sample='../Validation/Fixtures/factory';
    const ref=JSON.parse(readFileSync(new URL(sample+'/reference.json',import.meta.url)));
    assert.deepEqual(ref.values,[1,1,5,1,1,0]);
    assert(!readFileSync(new URL(sample+'/methods.js',import.meta.url),'utf8').includes('"Rigidbody2D"'));
    for(const hz of [15,30,60,90,120]){
        const app=play(sample),t=app.script('FactoryLab');
        assert(app.doc.world2D);
        assert.equal(app.doc.types.$factory.Rigidbody2D,'native');
        assert.equal(t.source.value,53);
        const prints=[];
        const verify=runInNewContext(readFileSync(new URL('../Validation/Interop/FactoryTrace.js',import.meta.url),'utf8')+
            '\npolyExtension.beforeTick',{factoryReference:ref,print:message=>prints.push(message)});
        for(let i=0;i<hz;i++){app.tick(1,1/hz);verify(app.state)}
        assert.equal(prints.length,1);
        assert.match(prints[0],/ PASS$/);
        assert(t.actor.$node.p.y<-1.45);
        assert.deepEqual([t.before,t.after,t.checks,t.body.entered,t.body.exited,t.body.updates||0],ref.values);
        assert.equal(t.body.$enabled,false);
        assert.equal(t.body.$node.body.d2,true);
    }
});

test('Start waves and additions respect Play Mode boundaries at FixedUpdate, Update and LateUpdate',()=>{
    // Validation/PlayMode/StartupChecks.cs, including reversed script order
    // and an AddComponent in a nested Start.
    for(const expected of ['F 0.2 u 0.1 0.5 0.3 l 0.4','U u 0.2 l 0.1 0.5 0.3 1.4','L l 0.2 1.1 1.5 1.3 1.4']){
        const trace=[];
        let frame=0,first=-1;
        function tick(r,phase){
            if(first===-1&&expected[0]===phase){
                first=frame;
                trace.push(phase);
                r.call('Behaviour','set_enabled',r.map[1].scripts[1],[true]);
            }
            if(frame===first&&phase!=='F')trace.push(phase.toLowerCase());
        }
        const start=id=>trace.push((frame-first)+'.'+id);
        const types={Clock:{FixedUpdate:0,Update:1,LateUpdate:2},Starter:{Start:3},
            Early:{Start:4},Late:{Start:5},Chain:{Start:6},Second:{Start:7},
            $factory:{Chain:{kind:'script',order:15},Second:{kind:'script',order:16}}};
        const script=(type,order,enabled=true)=>({type,order,enabled,fields:{}});
        const add=(r,type)=>r.call('GameObject','AddComponent',r.map[1].components.GameObject,[],type);
        const s=polyScene({v:1,types,nodes:[
            {id:1,scripts:[script('Clock',-20),script('Starter',10,false)]},
            {id:2,parent:1,active:false,scripts:[script('Early',-10)]},
            {id:3,parent:1,active:false,scripts:[script('Late',20)]}
        ]},[
            r=>tick(r,'F'),r=>tick(r,'U'),r=>tick(r,'L'),
            r=>{start(2);r.enable(r.map[2],true);r.enable(r.map[3],true);add(r,'Chain')},
            ()=>start(1),()=>start(5),r=>{start(3);add(r,'Second')},()=>start(4)
        ]);
        for(;frame<5;frame++)s.tick(1/60);
        assert.equal(trace.join(' '),expected);
    }
});
