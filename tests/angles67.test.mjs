import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {polyMath,polyScene} from '../tools/runtime.mjs';

test('3,648 near-collinear pairs keep the 6.7 player equality decisions and Single results',()=>{
    const file=name=>readFileSync(new URL('../Validation/'+name,import.meta.url));
    const src=file('rotation-arcs.json.gz');
    assert.equal(createHash('sha256').update(src).digest('hex'),'26c43372f89e171f60cd9c8813d510d4beb2adcc3c937025faf2bfbba09758f2');
    const {values}=JSON.parse(gunzipSync(src,{maxOutputLength:4000000}));
    const result=gunzipSync(file('rotation-results67.bin.gz'),{maxOutputLength:3648*17});
    assert.equal(values.length,3648);
    assert.equal(result.length,17*values.length);
    const math=polyMath(null,67),scene=polyScene({v:1,mathVersion:67,nodes:[]},[]);
    const convert=r=>math.vec(r.map(Math.fround));
    let same=0,i=0;
    for(const row of values){
        const a=convert(row.a),b=convert(row.b),s=convert(row.s),t=convert(row.t);
        const n=x=>math.vector('Vector3','get_normalized',x,[]);
        const resolved=[
            math.vector('Vector3','Angle',null,[a,b]),
            math.vector('Vector3','Dot',null,[n(a),n(b)]),
            math.quat('Dot',null,[s,t]),
            math.quat('Angle',null,[s,t])
        ];
        for(const v of resolved){
            assert.equal(v,result.readFloatLE(i),'offset '+i);
            i+=4;
        }
        const decision=result[i++]===1;
        assert.equal(!!math.quat('op_Equality',null,[s,t]),decision);
        assert.equal(!!scene.call('Quaternion','op_Inequality',null,[s,t]),!decision);
        if(decision===row.equal)same++;
    }
    assert.equal(same,values.length);
});
