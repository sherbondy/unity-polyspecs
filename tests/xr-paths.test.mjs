import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,ar,sub,len,axisAngle}=polyMath();
const {strokes}=JSON.parse(readFileSync('Validation/Fixtures/rays/reference.json','utf8'));
const fixture='../Validation/Fixtures/rays';
const compare=(a,b)=>assert.ok(len(sub(a,b))<2e-5,JSON.stringify([a,b]));
test('Nine XRRayInteractor paths, reference planes and first hits follow the XRI Play Mode trace',()=>{
    const {state:s,script,tick}=play(fixture);
    const probe=script('RayProbe');probe.trace=0;
    const r=probe.ray,reference=s.find('Reference');
    let count=0,hit=0;
    for(const [i,data] of strokes.entries()){
        s.move(reference,data.ground);s.turn(reference,axisAngle(3*i,v(0,0,1)));
        const invoke=(name,...args)=>s.call(r.$type,name,r,args);
        invoke('set_lineType',data.lineType);invoke('set_sampleFrequency',19+i);
        const ray=ar(data.origin).concat(ar(data.direction));
        s.spatial.update({slot:2,x:.5,y:.5,held:false,ray});tick();
        compare(probe.origin,data.origin);compare(probe.forward,data.direction);
        assert.equal(probe.count,data.count,'point count for path '+i);
        for(let j=0;j<data.count;j++){compare(probe.points[j],data.points[j]);count++}
        assert.equal(!!probe.hit,data.collided,'hit for path '+i);
        assert.equal(probe.index,data.index);
        if(data.collided){
            hit++;
            compare(probe.point,data.hit);
            compare(r.currentHit.normal,data.normal);
            assert.ok(Math.abs(probe.distance-data.distance)<2e-5);
            assert(r.hovered===s.find('Ground').target);
        }
    }
    assert.equal(count,147);assert.equal(hit,6);
});
test('The Lens trace switches line shape at runtime and hits the same ground',()=>{
    const logs=[];
    const source=readFileSync('Validation/Interop/RayTrace.js','utf8');
    const send=runInNewContext(source+';polyExtension',{print:m=>logs.push(m),global:{PolySpecs:{submit:d=>s.spatial.update(d)}}});
    const {state:s,tick}=play(fixture,new Map(),{send});
    tick(20);
    assert.deepEqual(logs,['[PolySpecs] XRI curves PASS']);
});
