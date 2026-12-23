import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {play,polyMath,polyScene,loadExample} from '../tools/runtime.mjs';

const sample='../Validation/Fixtures/confetti';
const paperReference=JSON.parse(readFileSync('Validation/Fixtures/confetti/reference.json','utf8'));
const trace=readFileSync('Validation/Interop/ConfettiTrace.js','utf8');
const {v,v2,euler,rotate,sub,scale,len}=polyMath();
const call=(s,f,name,...args)=>s.call('ParticleSystem',name,f.c,args);
const module=(s,f,name)=>call(s,f,'get_'+name);
const edit=(s,x,name,...args)=>s.call(x.$type,name,x,args);
const near=(a,b,d=.00001)=>assert(Math.abs(a-b)<d,a+' vs '+b);
const vector=(a,b,d=.00001)=>near(len(sub(a,b)),0,d);

test('Translated mesh particles follow 24 Unity bakes, six collision paths and two ring lifetimes',()=>{
    for(const hz of [15,24,30,60,90,120]){
        const a=play(sample),messages=[];
        const step=runInNewContext(trace+';polyExtension.beforeTick',{paperReference,print:m=>messages.push(m)});
        for(let i=0;i<48;i++){
            step(a.state);
            a.tick(1,1/hz);
        }
        assert.deepEqual(a.logs,[]);
        assert.deepEqual(a.messages,[['confetti.result','12']]);
        assert.equal(a.script('ConfettiProbe').checks,12);
        assert.match(messages[0],/106 ring positions/);
        assert.match(messages.at(-1),/1728 vertex coordinates and 432 collision values PASS$/);
    }
});

test('World contacts use swept motion, layer selection and speed limits. Messages group two hits per object',()=>{
    const s=play(sample).state,fx=s.find('World 4').fx,floor=s.find('Floor');
    const hit=module(s,fx,'collision');
    const restart=()=>call(s,fx,'Simulate',0,false,true,false);
    const fire=()=>call(s,fx,'Emit',{position:v(0,.25,0),velocity:v(0,-20,0)},2);
    const fly=()=>call(s,fx,'Simulate',.03,false,false,false);
    const events=[],old=s.hook;
    s.hook=(n,name,args)=>{
        if(name==='OnParticleCollision')events.push([n.id,args[0].$node.id]);
        return old(n,name,args);
    };
    restart();fire();fly();
    assert.equal(fx.items.length,2);
    near(fx.items[0].velocity.y,6.4);
    near(fx.items[0].p.y,.1252);
    assert.deepEqual(events,[[fx.n.id,floor.id],[floor.id,fx.n.id]]);
    const list=[];
    const read=()=>s.call('ParticlePhysicsExtensions','GetCollisionEvents',null,[fx.c,floor.components.GameObject,list]);
    assert.equal(read(),2);
    vector(list[0].normal,v(0,1,0));vector(list[0].velocity,v(0,-20,0));
    near(list[0].intersection.y,.01);
    assert.equal(list[0].colliderComponent.$node,floor);
    list[0].normal.y=42;read();near(list[0].normal.y,1);
    fly();assert.equal(read(),0);assert.equal(list.length,0);
    restart();
    edit(s,hit,'set_collidesWith',0);
    fire();fly();
    near(fx.items[0].p.y,-.35);
    assert.equal(events.length,2);
    restart();
    edit(s,hit,'set_collidesWith',1<<27);
    edit(s,hit,'set_sendCollisionMessages',0);
    edit(s,hit,'set_minKillSpeed',7);
    fire();fly();
    assert.equal(fx.items.length,0);
    assert.equal(events.length,2);
});

function particleLevel(sliced,delayed){
    const {doc}=loadExample(sample);
    const floor=doc.nodes.find(n=>n.name==='Floor');
    const emitter=doc.nodes.find(n=>n.name==='World 3');
    const scenes=['Menu','Game'].map((name,index)=>({index,name,path:'Assets/'+name+'.unity',scale:100,dt:.02,
        offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],fov:60,aspect:1}));
    emitter.scene=floor.scene=1;
    emitter.p=[0,.45,0];
    Object.assign(emitter.particles,{prewarm:true,auto:true,emitting:true,duration:1.6,
        rate:34,delay:delayed ? .4 : 0,gravity:1,life:2,speed:0,capacity:144});
    emitter.particles.contacts.bounce=.8;
    const wall={...floor,id:12,name:'Ignore trigger',p:[0,.21,0],shapes:[{...floor.shapes[0],trigger:true}]};
    const masked={...floor,id:13,layer:1,name:'Ignore layer',p:[0,.32,0]};
    const nodes=[floor,wall,masked,emitter];
    let clock=0,queries=0,seen=0;
    const delivered=[];
    const s=polyScene({...doc,...scenes[0],nodes,scenes,camera:null},[],{
        sceneSliceMs:sliced?1:0,loadNow:()=>clock+=3,bytes:b=>Buffer.from(b,'base64'),
        sync:()=>seen++
    });
    const indexed=s.physics.indexed,hook=s.hook;
    s.physics.indexed=(...args)=>{queries++;return indexed(...args)};
    s.hook=(n,key,args)=>{
        if(key==='OnParticleCollision')delivered.push([n.name,args[0].$node.name]);
        return hook(n,key,args);
    };
    const op=s.call('SceneManagement.SceneManager','LoadSceneAsync',null,[1,0]);
    s.tick(.02);seen=0;
    let yields=0;
    s.tick(.02);
    while(s.loadingScene){
        assert.equal(op.isDone,0);assert.equal(seen,0);
        // Unity enters the activation frame before running the level's callbacks.
        // The remaining prewarm slices stay on that same clock, even with .01 ticks.
        assert.equal(s.time.frameCount,2);assert.equal(s.time.time,.04);
        assert(++yields<160);
        s.tick(.01);
    }
    assert.equal(op.isDone,1);assert.equal(seen,1);
    assert.equal(s.time.frameCount,2);
    assert.equal(s.time.time,.04);
    assert.equal(s.exceptionCount,0);
    const f=s.find(emitter.name).fx;
    assert(f.items.length>=35);
    assert(delivered.length>=2);
    assert(delivered.every(pair=>pair.includes(emitter.name)&&pair.includes(floor.name)));
    assert(queries<=2,'expected at most one query snapshot per simulation, got '+queries);
    return {s,delivered,yields,particles:f.items.map(p=>[p.p.y,p.velocity.y,p.age,p.life]),f};
}

test('Particle prewarm holds one Unity frame across load slices and preserves contact motion and messages',()=>{
    for(const delayed of [false,true]){
        const a=particleLevel(false,delayed),b=particleLevel(true,delayed);
        assert.equal(a.yields,0);assert(b.yields>70);
        assert.deepEqual(a.delivered,b.delivered);assert.deepEqual(a.particles,b.particles);
        // An explicit Simulate call remains synchronous. Re-read the scene
        // after the floor moves, even with a previous snapshot in the same frame.
        const s=b.s,f=b.f;
        b.delivered.length=0;
        s.move(s.find('Floor'),v(0,-20,0));
        s.call('Physics','SyncTransforms',null,[]);
        call(s,f,'Simulate',.4,false,false,true);
        assert.equal(f.paused,true);assert.equal(s.loadingScene,false);
        assert.equal(b.delivered.length,0);
    }
});

test('A tilted collision plane in local simulation uses its current world normal',()=>{
    const s=play(sample).state,fx=s.find('Plane 2').fx,floor=s.find('Floor');
    const q=euler(25,15,42),normal=rotate(q,v(0,1,0)),center=v(-.2,.7,.1);
    s.turn(floor,q);s.move(floor,center);
    s.turn(fx.n,q);s.move(fx.n,center);
    const planes=module(s,fx,'collision');
    assert.equal(edit(s,planes,'GetPlane',0).$node,floor);
    edit(s,planes,'RemovePlane',0);
    assert.equal(edit(s,planes,'get_planeCount'),0);
    edit(s,planes,'AddPlane',floor.components.Transform);
    assert.equal(edit(s,planes,'get_planeCount'),1);
    call(s,fx,'Simulate',0,false,true,false);
    call(s,fx,'Emit',{position:v(0,.05,0),velocity:v(0,-2,0)},1);
    call(s,fx,'Simulate',.05,false,false,false);
    vector(fx.items[0].velocity,v(0,1.6,0));
    vector(fx.items[0].p,v(0,.058,0));
    const entry=fx.events.get(floor)[0];
    vector(entry.normal,normal);
    vector(entry.intersection,polyMath().add(center,scale(normal,.01)));
});

test('Live particle rows preserve three-axis rotations, size, velocity and selected mesh without reapplying modules',()=>{
    const s=play(sample).state,n=s.find('Folded paper');
    n.fx.cfg.live=[];n.fx.cfg.sizeLife=7;
    const row=[0,0,0,.4,.2,0,255,128,0,255,0,1,45,.6,Math.PI/2,0,2,3,4,0];
    s.particles.live(n,[row]);
    const group=s.particles.geometry(n).values().next().value;
    assert.equal(group.vertices.length,5*12);
    assert.equal(group.indices.length,12);
    vector(v(...group.vertices.slice(0,3)),v(-.2,0,.1));
    vector(v(...group.vertices.slice(48,51)),v(0,.3,0));
    near(group.vertices[8],115/255);
    near(group.vertices[9],128/255*115/255);
    assert.throws(()=>s.particles.live(n,[row.slice(0,-1)]),/Bad live particle/);
    s.particles.live(n,[]);
    assert.equal(s.particles.geometry(n).size,0);
});

test('Runtime particle size, rotation and color by speed evaluate on the same velocity and retain returned struct isolation',()=>{
    const s=play(sample).state,f=s.find('Folded paper').fx;
    const main=module(s,f,'main');
    const curve=value=>s.call('ParticleSystem+MinMaxCurve','op_Implicit',null,[value]);
    const set=(handle,key,value)=>edit(s,handle,'set_'+key,value);
    const get=(handle,key)=>edit(s,handle,'get_'+key);
    set(module(s,f,'collision'),'enabled',false);
    for(const [key,value] of [['X',.25],['Y',.5],['Z',.75]])set(main,'startSize'+key,curve(value));
    const size=module(s,f,'sizeBySpeed'),rot=module(s,f,'rotationBySpeed');
    set(size,'enabled',true);set(size,'separateAxes',true);set(size,'range',v2(2,6));
    set(rot,'enabled',true);set(rot,'separateAxes',true);set(rot,'range',v2(2,6));
    for(const [key,value] of [['x',1],['y',2],['z',3]]){
        set(size,key,curve(value));set(rot,key,curve(value));
    }
    const range=get(size,'range');
    range.y=100;
    assert.equal(get(size,'range').y,6);
    call(s,f,'Simulate',0,false,true,false);
    call(s,f,'Emit',{velocity:v(4,0,0),rotation3D:v()},1);
    call(s,f,'Simulate',.1,false,false,false);
    const rows=Array(1);
    call(s,f,'GetParticles',rows);
    const part=rows[0];
    vector(edit(s,part,'GetCurrentSize3D',f.c),v(.25,1,2.25));
    vector(edit(s,part,'get_rotation3D'),scale(v(1,2,3),.1*180/Math.PI));
    const c=module(s,f,'colorBySpeed');
    set(c,'enabled',true);
    set(c,'color',s.call('ParticleSystem+MinMaxGradient','op_Implicit',null,[{r:0,g:1,b:.2,a:1}]));
    assert.equal(edit(s,part,'GetCurrentColor',f.c).b,51);
    set(c,'enabled',false);
    assert.equal(edit(s,part,'GetCurrentColor',f.c).b,255);
});
