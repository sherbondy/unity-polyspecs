import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
import {verifyPrecision} from '../tools/precision-evidence.mjs';

test('signed Lens preserves Unity curve values, finite differences and vector and matrix stores',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/interpolation.json'));
    assert.equal(verifyPrecision(proof),0);
    const {comparison:q}=proof;
    for(const i of [0,1,24,27,34,45]){
        const edited=Buffer.from(q.simulator,'base64');
        edited[i*4]^=1;
        assert.throws(()=>verifyPrecision({...proof,comparison:{...q,simulator:edited.toString('base64')}}));
    }
});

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
                assert.equal(result[k],Math.fround(rgba[k]),'gradient '+i+' at '+t+', channel '+k);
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
    assert.equal(s.curves.evaluate(g.curves[1],.39),Math.fround(.3));
    assert.equal(s.curves.evaluate(g.curves[1],.4),1);
});

test('the byte interpolator follows the sRGB transfer curve independently of authored colors',()=>{
    const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/curves.js','utf8');
    const words=source.match(/const srgbCoefficients=\[([\d,\s]+)\]/)[1].trim().split(',').map(Number);
    const expected=[];
    const encode=x=>255*(x<=.0031308?12.92*x:1.055*(x**(1/2.4))-.055);
    // Eight bands per exponent. Use the center of each group of 4096
    // adjacent Singles in a band for an independent least-squares fit.
    for(let exp=-13;exp<0;exp++)for(let band=8;band<16;band++){
        let sum=0,slope=0;
        for(let i=0;i<256;i++){
            const mid=i+(4096-1)/(2*4096);
            const value=encode((band+mid/256)*2**(exp-3));
            sum+=value;slope+=(i-127.5)*value;
        }
        slope*=12/(256*(256**2-1));
        expected.push(Math.round(128*(sum/256-127.5*slope+.5)),Math.round(65536*slope));
    }
    assert.deepEqual(words,expected);
});
