import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
import {comparisonReport} from '../tools/compare-physics.mjs';

const {v,q,len,sub}=polyMath();
const fixture='../Validation/Fixtures/sweeps',mask=1<<26;
test('Sphere, capsule, box and rigidbody overloads run in the exported Unity component',()=>{
    const app=play(fixture);app.tick(5);
    assert.equal(app.doc.sweeps,true);
    assert.equal(app.script('SweepProbe').passed,12);
    assert.deepEqual(app.messages,[['sweep.result','12']]);
    assert.deepEqual(app.logs,[]);
});
test('1,620 sweeps preserve Unity target identity across six primitive and mesh targets',()=>{
    const r=comparisonReport(),rows=Object.values(r.sweeps);
    assert.deepEqual(r,JSON.parse(readFileSync('Validation/physics.json','utf8')));
    const total=key=>rows.reduce((n,item)=>n+item[key],0);
    assert.equal(total('samples'),1620);assert.equal(total('matches'),1620);
    assert.equal(total('hits'),1068);
    assert(total('distancesWithin1mm')>=1063);assert(Math.max(...rows.map(o=>o.maxDistanceErrorMm))<1.4);
    assert(total('pointsWithin5mm')>=1055);assert(total('matchingTriangles')>=1067);
    assert(total('normalsWithin3deg')>=1059);
});
test('Multiple hit queries keep the initial overlap and report a zero point and inverse normal',()=>{
    const {state:s}=play(fixture),h=s.physics.sweeps;
    const p=v(0,47,2),dir=v(0,0,10);
    for(const shape of [h.box(p,v(.1,.1,.1),q()),h.capsule(p,p,.08),h.capsule(v(0,46.9,2),v(0,47.1,2),.05)]){
        const hits=h.cast(shape,dir,6,mask,0,true);
        assert.equal(hits.length,2);
        assert.equal(hits[0].distance,0);
        assert.equal(len(hits[0].point),0);assert.equal(len(sub(hits[0].normal,v(0,0,-1))),0);
        assert.equal(hits[1].collider.$node.name,'Ball');
        assert.equal(h.cast(shape,dir,6,mask)[0].collider.$node.name,'Ball');
        assert.equal(h.cast(shape,v(),6,mask).length,0);
        assert.equal(h.cast(shape,dir,6,0).length,0);
        assert.equal(h.cast(shape,dir,-1,mask).length,0);
    }
});
test('Rigidbody sweeps exclude the body and respect the caller’s trigger choice',()=>{
    const app=play(fixture),s=app.state,h=s.physics.sweeps,n=app.script('SweepProbe').body.$node;
    const dir=v(0,0,1);
    s.find('First gate').shapes[0].trigger=true;
    assert.equal(h.body(n,dir,5,1)[0].collider.$node.name,'Ball');
    assert.equal(h.body(n,dir,5,2)[0].collider.$node.name,'First gate');
    assert.equal(h.body(n,dir,1,2).length,0);
    assert.equal(h.body(n,dir,5,2).some(t=>t.rigidbody?.$node===n),false);
});
test('A fingertip-sized sphere can reach behind a mesh opening. Larger casts catch its lip.',()=>{
    const {state:s}=play(fixture),h=s.physics.sweeps;
    const source=s.world(s.find('Window')),M=polyMath();
    const d=M.rotate(source.q,v(0,0,1)),o=sub(source.p,M.scale(d,2));
    const thin=h.cast(h.capsule(o,o,.05),d,6,mask)[0],thick=h.cast(h.capsule(o,o,.36),d,6,mask)[0];
    assert(Math.abs(thin.distance-2.71)<.0001);
    assert(thick.distance<2&&thick.distance>1.64);
    assert.equal(thin.collider,thick.collider);
    assert.notEqual(thin.triangleIndex,thick.triangleIndex);
});
