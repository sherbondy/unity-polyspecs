import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {play,polyMath} from '../tools/runtime.mjs';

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
    near(list[0].intersection.y,0);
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
    vector(entry.intersection,center);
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
