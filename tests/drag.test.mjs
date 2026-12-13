import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
const {ar,v,color}=polyMath();
const path='../Validation/Fixtures/drag';
const reference=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));

test('Five ParticleSystems reproduce Unity base and animated velocities at seven rates',()=>{
    for(const hz of new Set(reference.map(r=>r.hz))){
        const app=play(path),s=app.state,p=app.script('DragProbe');
        p.manual=true;
        const invoke=(key,...args)=>s.run(app.doc.symbols.findIndex(k=>k.endsWith('.'+key)),[p,...args]);
        invoke('ResetCloud');
        for(const r of reference.filter(t=>t.hz===hz)){
            while(p.frames<r.frames)invoke('Advance',1/hz);
            assert.equal(p.count,r.count);
            assert.equal(p.limit,r.limit);
            assert.equal(p.diameter,r.diameter);
            assert.deepEqual([...ar(p.tint)],r.rgba);
            for(const key of ['positions','velocity','total']){
                for(let i=0;i<r.count;i++){
                    const a=p[key][i],b=r[key][i];
                    const err=Math.hypot(a.x-b[0],a.y-b[1]);
                    assert.ok(err<2e-6,hz+' Hz frame '+p.frames+' '+key+' '+i+' error '+err);
                }
            }
        }
    }
});

test('Particle arrays are snapshots, SetParticles replaces the selected range, and lifetime removal is explicit',()=>{
    const app=play(path),s=app.state;
    const ps=s.find('Emitter 0').fx.c;
    const call=(method,...args)=>s.call('ParticleSystem',method,ps,args);
    const pack=s.zero('ParticleSystem+EmitParams');
    const set=(name,val)=>s.call(pack.$type,'set_'+name,pack,[val]);
    set('startLifetime',2);set('startColor',color(3,7,255,75));
    for(let i=0;i<3;i++){set('position',v(i,1,2));call('Emit',pack,1)}
    const out=[null,null,null];
    assert.equal(call('GetParticles',out,1,1),1);
    assert.equal(out[0].position.x,1);
    out[0].position.x=17;out[0].startColor.g=255;
    const single=[null];call('GetParticles',single,1,1);
    assert.equal(single[0].position.x,1);
    assert.equal(single[0].startColor.g,7);
    call('SetParticles',out,1,1);
    assert.equal(call('GetParticles',out),2);
    assert.equal(out[0].position.x,0);assert.equal(out[1].position.x,17);
    out[0].remainingLifetime=-1;
    call('SetParticles',out,2);
    assert.equal(call('get_particleCount'),1);
});

test('MinMax curves, gradients and rate handles retain value semantics',()=>{
    const app=play(path),s=app.state;
    const fx=s.find('Emitter 1').fx.c;
    const emission=s.call('ParticleSystem','get_emission',fx,[]);
    const call=(type,name,x,...args)=>s.call('ParticleSystem+'+type,name,x,args);
    const curve=call('MinMaxCurve','.ctor',null,2,8);
    assert.equal(call('MinMaxCurve','Evaluate',curve,.12,.5),5);
    const property=(name,...args)=>call('EmissionModule',name,emission,...args);
    property('set_rateOverTime',curve);
    call('MinMaxCurve','set_constantMax',curve,22);
    assert.equal(property('get_rateOverTime').constantMax,8);
    const linear=s.call('AnimationCurve','Linear',null,[0,1,1,3]);
    const single=call('MinMaxCurve','.ctor',null,4,linear);
    assert.equal(call('MinMaxCurve','Evaluate',single,.25),6);
    const ink=call('MinMaxGradient','.ctor',null,color(1,0,0,1),color(0,0,1,1));
    assert.deepEqual([...ar(call('MinMaxGradient','Evaluate',ink,.2,.75))],[.25,0,.75,1]);
});
