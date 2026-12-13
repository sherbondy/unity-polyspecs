import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const ref=JSON.parse(readFileSync('Validation/Fixtures/noise/reference.json'));
const M=polyMath();
const fixture=()=>play('../Validation/Fixtures/noise');
const close=(a,b,tolerance=1e-5)=>assert(Math.abs(a-b)<tolerance,a+' against '+b);

test('Unity NoiseModule remap, animated velocity, angle, current size and actual baked width',()=>{
    const {state:s,script,tick}=fixture();
    tick(5);
    const p=script('NoiseProbe');
    for(const [v,target] of [[p.position,ref.p],[p.velocity,ref.v],[p.motion,ref.a]])
        for(const [i,key] of ['x','y','z'].entries())close(v[key],target[i]);
    for(const k of ['angle','count','size','level','octaves','frequency'])close(p[k],ref[k]);
    assert.equal(!!p.mapped,ref.mapped);
    const vertices=s.particles.geometry(s.find('Measured')).values().next().value.vertices;
    close(Math.hypot(vertices[0]-vertices[12],vertices[1]-vertices[13],vertices[2]-vertices[14]),ref.width);
    const source=s.find('Measured').components.ParticleSystem;
    const n=s.call(source.$type,'get_noise',source,[]);
    assert.equal(s.call(n.$type,'get_quality',n,[]),1);
    s.call(n.$type,'set_strengthMultiplier',n,[.1]);
    close(s.call(n.$type,'get_strengthX',n,[]).constantMax,.1);
    s.call(n.$type,'set_enabled',n,[0]);
    const flat=s.particles.geometry(s.find('Measured')).values().next().value.vertices;
    close(Math.hypot(flat[0]-flat[12],flat[1]-flat[13]),ref.size);
});

test('Portable field matches the scale of Unity motion across 24 frequency and quality combinations',()=>{
    const {state:s}=fixture();
    const field=s.turbulence,settings=field.defaults();
    const sets=new Map();
    function generate(count,seed,extent){
        const next=()=>Math.fround(Math.fround(Math.fround((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*extent)-Math.floor(extent*.5));
        return Array.from({length:count},()=>M.v(next(),next(),next()));
    }
    assert.equal(ref.rows.length,24);
    for(const row of ref.rows){
        const {frequency,quality,count,origin,extent}=row;
        if(!sets.has(origin))sets.set(origin,generate(count,origin,extent));
        const samples=sets.get(origin);
        assert.equal(count,samples.length);
        Object.assign(settings,{frequency,quality,damping:false});
        let sum=0,squares=0;
        for(const p of samples){
            const x=field.field(p,settings),speed=2*Math.hypot(x.x,x.y,x.z);
            sum+=speed;squares+=speed*speed;
        }
        // This is a distribution test. No assertion about matching paths.
        close(sum/count/row.mean,1,.05);
        close(Math.sqrt(squares/count)/row.rms,1,.05);
    }
});

test('Curl field phase, octave weighting, damping and axis independence',()=>{
    const {state:s,tick}=fixture(),field=s.turbulence;
    const x=M.v(.5,-3.8,2.3);
    const a=field.defaults(),run=(extra={},p=x,t=0)=>field.field(p,{...a,...extra},t);
    const base=run(),second=run({frequency:1}),sum=run({octaveCount:2});
    for(const key of ['x','y','z']){
        close(base[key],run({damping:false})[key]*2);
        close(sum[key],(base[key]+second[key])/1.5);
    }
    assert.notEqual(base.x,run({},x,.08).x);
    const low=run({quality:0}),shifted=run({quality:0},M.add(x,M.v(.2)));
    assert.equal(low.x,shifted.x);assert.equal(low.y,shifted.y);assert.notEqual(low.z,shifted.z);
    tick(120);
    for(let i=0;i<3;i++){
        const n=s.find('Flow '+i),f=n.fx,source=n.components.ParticleSystem;
        assert(f.items.length>0);
        const start=f.scroll;
        s.call('ParticleSystem','Pause',source,[0]);tick(2);
        assert.equal(f.scroll,start);
        s.call('ParticleSystem','Play',source,[0]);tick(1);
        assert(f.scroll>start);
    }
});
