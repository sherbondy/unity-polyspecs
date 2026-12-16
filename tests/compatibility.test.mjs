import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';

test('CIL arithmetic, branches, collections, transform overloads, duplication and coroutines agree with Unity',()=>{
    const expected=JSON.parse(readFileSync(new URL('../Examples/conformance/unity.json',import.meta.url)));
    const {script,tick}=play('conformance');
    const c=script('ArithmeticProbe');
    assert.equal(c.stage,11);
    tick();assert.ok(c.pulse);
    for(const [key,value] of Object.entries(expected)) {
        if(key==='right') {
            ['x','y','z'].forEach((axis,i)=>assert.ok(Math.abs(c.right[axis]-value[i])<1e-5));
        } else if(key==='clone')assert.equal(c.clone.$node.name,value);
        else assert.equal(c[key],value,key);
    }
    tick(4);
    assert.equal(c.stage,111);assert.ok(!c.pulse);
});

test('FixedUpdate, Update, LateUpdate and pause distinguish the unscaled clock from bounded game time',()=>{
    const calls=[];
    const types={Monitor:{FixedUpdate:0,Update:1,LateUpdate:2,OnApplicationPause:3}};
    const s=polyScene({v:1,dt:.02,types,nodes:[{id:1,scripts:[{type:'Monitor',enabled:true,fields:{}}]}]},
      ['fixed','update','late','pause'].map(k=>(state,args)=>calls.push([k,state.time.deltaTime,args[1],state.time.time])));
    s.tick(.05);
    assert.deepEqual(calls.map(a=>a[0]),['fixed','fixed','fixed','update','late']);
    assert.equal(calls[0][1],.02);assert.equal(calls[3][1],.05);
    assert.deepEqual(calls.map(a=>a[3]),[0,.02,.04,.05,.05]);
    s.pause(true);s.tick(.1);s.pause(false);
    assert.deepEqual(calls.slice(5).map(a=>a[2]),[1,0]);
    s.time.timeScale=0;s.tick(1);
    assert.equal(s.time.deltaTime,0);
    assert.equal(s.time.unscaledDeltaTime,1);
    assert.equal(s.time.unscaledTime,1.05);
    assert.equal(s.time.realtimeSinceStartup,1.05);
    s.call('Time','set_maximumDeltaTime',null,[.125]);
    s.call('Time','set_timeScale',null,[2]);
    s.tick(.2);
    assert.equal(s.time.deltaTime,.125);
    assert.equal(s.time.unscaledDeltaTime,.2);
    assert.equal(s.time.time,.175);
    assert.equal(s.time.unscaledTime,1.25);
    assert.equal(s.call('Time','get_fixedUnscaledDeltaTime',null,[]),Math.fround(.01));
    s.call('Time','set_maximumParticleDeltaTime',null,[.015]);
    assert.equal(s.call('Time','get_maximumParticleDeltaTime',null,[]),Math.fround(.015));
    assert.equal(s.call('Time','get_timeSinceLevelLoad',null,[]),Math.fround(.175));
    assert.equal(s.call('Time','get_timeSinceLevelLoadAsDouble',null,[]),.175);
    assert.throws(()=>s.call('Time','set_maximumDeltaTime',null,[-1]));
});

const {v}=polyMath();
const shape=(options={})=>({size:[1,1,1],center:[0,0,0],enabled:true,trigger:false,sphere:false,bounce:0,...options});
for(const planar of [false,true]){
    const d2=planar?'2D':'';
    test('Gravity, collision response and resting contact '+(d2||'3D'),()=>{
        const hits=[];
        const state=polyScene({v:1,dt:.01,types:{Ball:{['OnCollisionEnter'+d2]:0}},nodes:[
          {id:1,name:'Ball',p:[0,2,0],shapes:[shape({d2:planar,sphere:true})],body:{d2:planar},scripts:[{type:'Ball',enabled:true,fields:{}}]},
          {id:2,name:'Floor',p:[0,-.5,0],shapes:[shape({d2:planar,size:[4,1,4]})]}]},
          [(s,[self,other])=>hits.push([other.gameObject.$node.name,other.normal.y])]);
        for(let i=0;i<150;i++)state.tick(.01);
        assert.ok(Math.abs(state.map[1].p.y-.5)<1e-6);
        assert.ok(Math.abs(state.map[1].body.velocity.y)<1e-6);
        assert.deepEqual(hits,[['Floor',1]]);
    });
    test('Trigger enter, stay, exit and inactive shapes '+(d2||'3D'),()=>{
        const events=[];
        const phases=['Enter','Stay','Exit'];
        const state=polyScene({v:1,types:{Receiver:Object.fromEntries(phases.map((k,i)=>['OnTrigger'+k+d2,i]))},nodes:[
            {id:1,shapes:[shape({d2:planar,trigger:true})],scripts:[{type:'Receiver',enabled:true,fields:{}}]},
            {id:2,name:'Drop',p:[0,2,0],body:{d2:planar,kinematic:true},shapes:[shape({sphere:true,d2:planar})]},
            {id:3,active:false,body:{d2:planar},shapes:[shape({d2:planar})]},
            {id:4,body:{d2:!planar},shapes:[shape({d2:!planar})]}
        ]},phases.map(phase=>(s,[self,collider])=>events.push([phase,collider.$node.name])));
        for(const y of [2,.75,.5,1.8,2]){state.map[2].p.y=y;state.tick(.02)}
        assert.deepEqual(events,(planar?phases:['Enter','Stay','Stay','Exit']).map(p=>[p,'Drop']));
    });
}
test('Rays hit the closest enabled surface and respect distance, 2D separation and bounds',()=>{
    const s=polyScene({v:1,nodes:[{id:10,p:[0,0,4],shapes:[shape()]},{id:11,p:[0,0,2],shapes:[shape({sphere:true})]},
        {id:12,p:[0,0,1],shapes:[shape({d2:true})]}]},[]);
    const ray={origin:v(),direction:v(0,0,1)};
    assert.equal(s.physics.raycast(ray,1),null);
    assert.equal(s.physics.raycast(ray).distance,1.5);
    assert.equal(s.physics.raycast(ray).transform.$node.id,11);
    assert.equal(s.physics.overlap(v(0,0,3),.6).length,2);
    s.enable(s.map[11],false);
    assert.equal(s.physics.raycast(ray).distance,3.5);
    assert.equal(s.physics.raycast({origin:v(1,0,0),direction:ray.direction}),null);
});

test('Unity timed coroutine deadlines and resume order at rational capture rates and a scaled clock',()=>{
    const fixture=JSON.parse(readFileSync('Validation/yield-clock.json'));
    assert.deepEqual(fixture.cases.map(x=>x.hz),[60,30,90,24]);
    for(const c of fixture.cases){
        const order=[];
        const resume=(r,[it])=>{
            if(it.count>0)order.push(r.time.frameCount*100+it.id);
            if(it.count===(it.wait.seconds>0&&it.wait.seconds<.11?64:3))return 0;
            it.count++;
            it['<>2__current']=it.wait;
            return 1;
        };
        const s=polyScene({v:1,nodes:[{id:1,scripts:[{type:'Clock',fields:{}}]}],types:{Clock:{}}},[resume]);
        s.call('Time','set_captureDeltaTime',null,[Math.fround(1/c.hz)]);
        s.time.timeScale=c.scale;
        const owner=s.map[1].scripts[0];
        c.samples.forEach((row,id)=>s.coroutine(owner,{$next:0,count:0,id,wait:s.call('WaitForSeconds','.ctor',null,[row.seconds])}));
        // The measuring coroutine cancels its owner on the next null
        // yield, before the final frame's timed continuations.
        for(let i=1;i<4*c.hz/c.scale;i++)s.tick(1/120);
        for(const [id,row] of c.samples.entries()){
            assert.deepEqual(order.filter(v=>v%100===id).map(k=>Math.floor(k/100)),row.resumed,c.hz+' Hz, '+row.seconds+' seconds');
        }
        const i=order.findIndex((x,i)=>c.order[i]!==x);
        assert.equal(i,-1,c.hz+' Hz at '+i+', got '+order.slice(i,i+8)+' expected '+c.order.slice(i,i+8));
        assert.equal(order.length,c.order.length);
    }
});
