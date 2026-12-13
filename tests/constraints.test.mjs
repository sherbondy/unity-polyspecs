import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {vec,v,qnorm,len,sub,dot}=polyMath();
const frames=JSON.parse(readFileSync('Validation/Fixtures/constraints/reference.json'));
const fixture=()=>play('../Validation/Fixtures/constraints');
test('native Position, Rotation, Scale, Parent, Aim and LookAt trajectories',()=>{
    const {state:s,tick}=fixture();
    assert.equal(frames.length,32);
    for(const row of frames){
        assert.equal(row.targets.length,72);
        for(const src of row.sources){
            const n=s.find(src.name);
            n.p=vec(src.p);n.q=vec(src.q);n.s=vec(src.s);
        }
        tick();
        for(const t of row.targets){
            const n=s.find(t.name),a=qnorm(n.q),b=qnorm(vec(t.q));
            const degrees=360/Math.PI*Math.acos(Math.min(1,Math.abs(dot(a,b)+a.w*b.w)));
            const info=t.name+' frame '+row.i;
            assert(len(sub(n.p,vec(t.p)))<.00001,info+' translation');
            assert(degrees<.0002,info+' rotation '+degrees);
            // Native ScaleConstraint approximates exponentiation.
            assert(len(sub(n.s,vec(t.s)))<.0072,info+' scale');
        }
    }
});
test('compiled C# source mutations copy structs, preserve links and apply axis masks',()=>{
    const app=fixture();app.tick();
    const s=app.state,probe=app.script('ConstraintProbe');
    assert.equal(probe.previous,1);
    assert.equal(probe.count,2);
    assert.deepEqual(app.logs,['PolySpecs constraint source APIs PASS']);
    const n=s.find('Scripted');
    assert.equal(n.p.y,1.96875);
    n.p=v(50,100,13);
    app.tick();
    assert.equal(n.p.z,13);
    assert.equal(n.p.x,0);
    const c=s.component(n,'Animations.IConstraint');
    assert.equal(c.$type,'Animations.PositionConstraint');
    s.call(c.$type,'set_constraintActive',c,[false]);
    n.p=v(1,2,3);app.tick();
    assert.equal(n.p.y,2);
});
test('later sources update before dependents and cycles terminate',()=>{
    const app=fixture(),s=app.state;
    const n=s.find('PositionConstraint Root'),t=s.find('Scripted');
    const a=n.constraints[0],b=t.constraints[0];
    const connect=(c,to)=>s.call(c.$type,'SetSources',c,[[{sourceTransform:s.component(to,'Transform'),weight:1}]]);
    connect(a,t);
    app.tick();
    assert(Math.abs(n.p.y-1.81875)<.000001);
    connect(b,n);
    app.tick(4);
    assert(Number.isFinite(t.p.y)&&Number.isFinite(n.p.y));
    assert.throws(()=>s.call(a.$type,'GetSource',a,[2]),/out of range/);
});
