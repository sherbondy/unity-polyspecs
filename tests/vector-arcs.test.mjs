import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {polyMath} from '../tools/runtime.mjs';

const reference=JSON.parse(readFileSync(new URL('../Validation/vector-arcs.json',import.meta.url)));
for(const [key,name,delta] of [['clamp','Slerp'],['open','SlerpUnclamped'],['move','RotateTowards',.3],['negative','RotateTowards',-.4]]){
    test('Vector3.'+name+' ('+key+') agrees with Unity for antipodes, tiny vectors and signed steps',()=>{
        const p=polyMath();
        assert.equal(reference.length,98);
        for(const r of reference){
            const args=[p.vec(r.a),p.vec(r.b),r.u];
            if(delta!==undefined)args.push(delta);
            const vector=p.ar(p.vector('Vector3',name,null,args));
            const distance=Math.hypot(...vector.map((x,i)=>x-r[key][i]));
            assert(distance<1e-5,JSON.stringify({key,r,vector,distance}));
        }
    });
}

test('Native and managed rotation thresholds match 3,648 Unity vector and quaternion pairs',()=>{
    const {values}=JSON.parse(gunzipSync(readFileSync(new URL('../Validation/rotation-arcs.json.gz',import.meta.url))));
    const m=polyMath(),f=Math.fround,vec=v=>m.vec(v.map(f));
    assert.equal(values.length,3648);
    function rotation(q,expected){
        const r=m.ar(q);
        assert(Math.min(...[1,-1].map(sign=>Math.hypot(...r.map((x,i)=>x-sign*expected[i]))))<2e-6);
    }
    for(const row of values){
        const a=vec(row.a),b=vec(row.b),normalized=x=>m.vector('Vector3','get_normalized',x,[]);
        assert.equal(m.vector('Vector3','Dot',null,[normalized(a),normalized(b)]),f(row.dot));
        assert(Math.abs(m.vector('Vector3','Angle',null,[a,b])-row.v)<5e-6);
        const pair=[vec(row.s),vec(row.t)];
        assert.equal(m.quat('Dot',null,pair),f(row.qd));
        assert.equal(!!m.quat('op_Equality',null,pair),row.equal);
        assert(Math.abs(m.quat('Angle',null,pair)-row.rotation)<5e-6);
        rotation(m.quat('FromToRotation',null,[a,b]),row.p);
        rotation(m.quat('FromToRotation',null,[a,m.scale(b,-1)]),row.neg);
    }
    rotation(m.quat('AngleAxis',null,[81,m.v()]),[0,0,0,1]);
    assert.equal(m.vector('Vector3','Normalize',null,[m.v(.000005)]).x,0);
});
