import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {ar}=polyMath();
const {samples,start}=JSON.parse(readFileSync('Validation/Fixtures/curves/reference.json'));
function fixture(){
    const app=play('../Validation/Fixtures/curves');
    return {g:app.script('CurveProbe'),s:app.state,tick:app.tick};
}
test('AnimationCurve and Gradient use the same 324 independent sample times as Unity',()=>{
    const {g,s}=fixture();
    assert.equal(samples.length,324);
    for(const {t,curves,ramps} of samples){
        assert.equal(curves.length,7);assert.equal(ramps.length,4);
        for(const [i,y] of curves.entries()){
            const v=s.curves.evaluate(g.curves[i],t);
            assert(Math.abs(v-y)<2e-6,'curve '+i+' at '+t);
        }
        for(const [i,rgba] of ramps.entries()){
            const result=ar(s.curves.gradient(g.ramps[i],t));
            for(let k=0;k<4;k++){
                const tolerance=i===3&&k<3?1/255+1e-6:2e-6;
                assert(Math.abs(rgba[k]-result[k])<tolerance,'gradient '+i+' at '+t+', channel '+k);
            }
        }
    }
});
test('C# creates weighted curves and gradients at runtime and gets value copies of the keys',()=>{
    const {tick,g}=fixture();tick();
    for(const [name,ref] of Object.entries(start)){
        if(Array.isArray(ref))assert(ar(g[name]).every((x,i)=>Math.abs(x-ref[i])<2e-6),name);
        else assert(Math.abs(g[name]-Number(ref))<2e-6,name);
    }
});
test('A loop wraps at the final key, a stepped curve holds the left value until its next key',()=>{
    const {g,s}=fixture();
    assert.equal(s.curves.evaluate(g.curves[0],1),s.curves.evaluate(g.curves[0],0));
    assert.equal(s.curves.evaluate(g.curves[1],.39),.3);
    assert.equal(s.curves.evaluate(g.curves[1],.4),1);
});
