import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/flight';
const flightData=JSON.parse(readFileSync('Validation/Fixtures/flight/reference.json'));
const trace=readFileSync('Validation/Interop/FlightTrace.js','utf8');
const {v,sub,len}=polyMath();
const near=(a,b,eps=1e-5)=>assert(Math.abs(a-b)<eps,a+' vs '+b);
const call=(s,c,name,...args)=>s.call(c.$type,name,c,args);
test('Compiled ParticleSystem creation, burst editing, 96 velocity paths and FPS UVs match a Unity reference',()=>{
    for(const hz of [15,24,30,60,90,120]){
        const a=play(path),messages=[];
        const step=runInNewContext(trace+';polyExtension.beforeTick',{flightData,print:m=>messages.push(m)});
        for(let i=0;i<98;i++){
            a.tick(1,1/hz);
            step(a.state);
        }
        assert.deepEqual(a.logs,[]);
        assert.equal(a.script('FlightProbe').checks,10);
        assert.match(messages.at(-1),/96 paths and 1632 motion and UV values PASS$/);
        assert.equal(a.state.find('Tracer').fx.items.length,1);
    }
});

test('Module edits stay dormant until enabled and Burst reads do not mutate the emitter',()=>{
    const a=play(path),s=a.state;
    a.tick();
    const c=s.find('Tracer').fx.c;
    const get=(h,k)=>call(s,h,'get_'+k);
    const set=(h,k,x)=>call(s,h,'set_'+k,x);
    const em=get(c,'emission');
    const b=call(s,em,'GetBurst',0);
    set(b,'time',1.25);
    near(get(call(s,em,'GetBurst',0),'time'),.01);
    call(s,em,'SetBurst',0,b);
    near(get(call(s,em,'GetBurst',0),'time'),1.25);
    set(em,'burstCount',0);
    assert.equal(get(em,'burstCount'),0);
    assert.throws(()=>call(s,em,'GetBurst',0));
    const velocity=get(c,'velocityOverLifetime'),force=get(c,'forceOverLifetime');
    for(const h of [velocity,force]){
        set(h,'enabled',0);
        set(h,'xMultiplier',2);
        near(get(h,'xMultiplier'),2);
    }
    call(s,c,'Simulate',0,false,true,false);
    call(s,c,'Emit',{position:v(),velocity:v(0,1,0)},1);
    call(s,c,'Simulate',.02,false,false,false);
    const item=c.$node.fx.items[0];
    near(len(sub(item.p,v(0,.02))),0);
    set(force,'enabled',1);
    set(velocity,'enabled',1);
    call(s,c,'Simulate',.02,false,false,false);
    near(item.velocity.x,.04);
    near(item.total.x,2.04);
    near(item.p.x,.0408);
});

const formations=JSON.parse(readFileSync('Validation/Fixtures/flight/formations.json'));
const {ar,rotate,euler}=polyMath();
function fresh(){
    const s=play(path).state;
    const node=s.makeNode({name:'Process'});
    const source=s.particleApi.addEmitter(node);
    const run=(name,...args)=>call(s,source,name,...args);
    const set=(type,k,x)=>call(s,run('get_'+type),'set_'+k,x);
    const render=(key,x)=>call(s,node.components.ParticleSystemRenderer,'set_'+key,x);
    run('Stop',1,0);
    set('main','startLifetimeMultiplier',10);
    set('main','startSpeedMultiplier',1);
    set('main','startSizeMultiplier',.2);
    set('emission','enabled',false);
    const start=()=>run('Simulate',0,false,true,false);
    const step=dt=>run('Simulate',dt,false,false,false);
    const batch=()=>s.particles.geometry(node).values().next().value;
    return {node,run,set,render,step,start,batch};
}
const compare3=(x,row)=>ar(x).forEach((n,j)=>near(n,row[j]));
test('Unity edge, circle and cone at two arc sizes with Loop, PingPong and BurstSpread',()=>{
    const {node,set,start,step,run}=fresh();
    assert.equal(formations.shapes.length,18);
    for(const row of formations.shapes){
        const mode=['Random','Loop','PingPong','BurstSpread'].indexOf(row.mode);
        const values={shapeType:{SingleSidedEdge:12,Circle:10,Cone:4}[row.k],angle:30,arc:row.arc,arcMode:mode,radiusMode:mode,
            radiusThickness:0,arcSpeedMultiplier:1,radiusSpeedMultiplier:1};
        for(const [k,x] of Object.entries(values))set('shape',k,x);
        start();run('Emit',4);
        row.start.forEach((p,i)=>compare3(node.fx.items[i].p,p));
        compare3(node.fx.items[0].velocity,row.vel);
        step(.3);run('Emit',4);
        row.end.forEach((p,i)=>compare3(node.fx.items[i+4].p,p));
    }
});

test('Unity seven sort modes and U/V flips affect geometry without reordering particle storage',()=>{
    const {node,set,render,start,step,run,batch}=fresh();
    set('shape','enabled',false);start();
    for(const position of [v(.2,0,.2),v(1,0,.1),v(.4,0,.8)]){
        run('Emit',{position,velocity:v()},1);step(.05);
    }
    const order=node.fx.items.map(p=>p.p.x);
    for(const row of formations.draws.slice(0,7)){
        render('sortMode',['None','Distance','OldestInFront','YoungestInFront','Depth','DistanceReverse','DepthReverse'].indexOf(row.name));
        const b=batch();
        row.order.forEach((x,i)=>near(b.vertices[48*i],x));
        assert.deepEqual(node.fx.items.map(p=>p.p.x),order);
    }
    for(const row of formations.draws.slice(7,11)){
        render('flip',v(...row.flip));
        // Unity begins with upper left, the Lens stream with lower left.
        const b=batch();
        near(b.vertices[42],row.uv[0]);
        near(b.vertices[43],row.uv[1]);
    }
});

test('Align to Direction follows four Unity launch vectors',()=>{
    const {node,set,start,run}=fresh();
    for(const [k,x] of Object.entries({shapeType:10,arcMode:3,radiusThickness:0,alignToDirection:1}))set('shape',k,x);
    start();run('Emit',4);
    const particles=[];
    particles.length=4;
    assert.equal(run('GetParticles',particles),4);
    formations.draws.slice(11).forEach((row,i)=>{
        compare3(node.fx.items[i].velocity,row.dir);
        compare3(particles[i].rotation3D,row.angles);
        compare3(rotate(euler(particles[i].rotation3D),v(0,0,1)),row.axis);
    });
});
