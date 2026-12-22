import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const f=Math.fround;
const sample=i=>({
    x:f(f(f(.17)*i)+f(.10237)),
    y:f(f(-1.50323)-2*i),
    z:f(f(f(-12.8725)+i)-.0625)
});
const [a,b,c]=[0,1,2].map(sample);

test('Single return values match the player for orientation and degenerate planes',()=>{
    const s=polyScene({v:1,mathVersion:67,nodes:[]},[]);
    assert.equal(s.call('Vector3','SignedAngle',null,[a,b,c]),-9.761506080627441);
    const shape=s.call('Plane','.ctor',null,[a,b,c]);
    const p=shape.normal;
    assert.deepEqual([p.x,p.y,p.z],[0,0,0]);
    assert.equal(Math.abs(shape.distance),0);
    const left={x:f(-4.125-.0625),y:f(-3.931)};
    const right={x:f(f(-4.125+f(.935))-.0625),y:f(f(-3.931)+f(.372))};
    assert.equal(s.call('Vector2','Angle',null,[left,right]),4.386062145233154);
});

test('Vector inequality negates equality for unordered and nonfinite lanes',()=>{
    const s=polyScene({v:1,mathVersion:67,nodes:[]},[]);
    for(const x of [NaN,Infinity,-Infinity]){
        for(const point of [s.v2(x,0),s.v(0,0,x)]){
            assert.equal(s.vectorOps.op_Equality(point,point),0);
            assert.equal(s.vectorOps.op_Inequality(point,point),1);
        }
    }
});

test('Kelvin lookup honors nonuniform intervals, endpoints and shared forward-light storage',()=>{
    const table=[[1000,1,.5,.125,1],[2000,.5,1,.25,1],[40000,.25,.75,1,1]];
    const m=polyMath(null,67);
    for(const [k,expected] of [[1000,[1,.5,.125,1]],[1500,[.75,.75,.1875,1]],[21000,[.375,.875,.625,1]],[40000,[.25,.75,1,1]]]){
        const sample=m.temperature(table,k);
        assert.deepEqual([sample.r,sample.g,sample.b,sample.a],expected);
    }
    for(const storage of [{colorTemperatures:table},{forward:{temperatures:table}}]){
        const s=polyScene({v:1,mathVersion:67,nodes:[],...storage},[]);
        const sample=s.call('Mathf','CorrelatedColorTemperatureToRGB',null,[21000]);
        assert.deepEqual([sample.r,sample.g,sample.b,sample.a],[.375,.875,.625,1]);
    }
});
