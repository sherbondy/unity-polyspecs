import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {play,polyScene} from '../tools/runtime.mjs';

const load=file=>JSON.parse(readFileSync(new URL('../Validation/'+file+'.json',import.meta.url)));
const ref=load('Fixtures/seed/reference');
const doc=load('Fixtures/seed/scene');
const fixture=()=>play('../Validation/Fixtures/seed');
const fresh=()=>polyScene({v:1,nodes:[],types:{},numerics:true,mathRandom:true,numericHashes:doc.numericHashes,
    numericText:true,rotations:true,affine:true},[]);
const close=(x,y,tolerance=1e-5)=>assert(Math.abs(x-y)<=tolerance,x+' expected '+y);
const xyz=['x','y','z'];
const mat=(s,args)=>s.numerics.call('float3x3','.ctor',null,args,'float3x3','Single');
const math=(s,op,args,type='float3x3')=>s.numerics.call('math',op,null,args,type,'float3x3');

test('Exported seed scene matches Unity geometry, text, state copies and hash values',()=>{
    assert.deepEqual(Object.keys(doc.numericHashes).sort(),['AffineTransform','bool2x2','double2','float3','float3Wide','uint3']);
    assert.equal(ref.values.length,571);
    assert.equal(ref.words.length,153);
    for(const hz of [10,30,60,120]){
        const app=fixture();app.tick(4,1/hz);
        const probe=app.script('SeedProbe');
        assert.deepEqual(Array.from(probe.words).slice(0,probe.marked),ref.words);
        assert.deepEqual(Array.from(probe.labels),ref.labels);
        assert.equal(probe.used,ref.values.length);
        ref.values.forEach((v,i)=>close(probe.values[i],v));
        const poses=app.state.childNodes(probe.$node);
        assert.equal(poses.length,64);
        let offset=ref.values.length-poses.length*8;
        for(const n of poses){
            assert(n.visible&&n.components.MeshRenderer);
            for(const k of xyz)close(n.p[k],ref.values[offset++]);
            for(const k of [...xyz,'w'])close(n.q[k],ref.values[offset++]);
            close(n.s.x,ref.values[offset++]);
        }
    }
});

test('The full unsigned range uses the high product word and cannot advance invalid streams',()=>{
    const s=fresh();
    const call=(n,x,args=[],out='UInt32')=>s.numerics.call('Random',n,x,args,out,'UInt32');
    assert.throws(()=>call('.ctor',null,[0]));
    assert.throws(()=>call('CreateFromIndex',null,[-1]));
    const r=call('CreateFromIndex',null,[0],'Random');
    const before=r.state;
    assert.throws(()=>call('NextUInt',r,[3,2]));
    assert.equal(r.state,before);
    assert.throws(()=>call('NextUInt',{state:0}));
    for(let i=0;i<4096;i++){
        const low=i*373,high=0xffffffff-i*613;
        const expected=low+Number((BigInt(r.state)*BigInt(high-low))>>32n);
        assert.equal(call('NextUInt',r,[low,high|0]),expected);
    }
    const original=r.state,alias=s.val(r);
    const v=call('NextFloat',alias,[],'Single');
    assert.equal(r.state,original);
    assert.equal(call('NextFloat',r,[],'Single'),v);
});

test('The pseudoinverse stays finite and preserves the range of collapsed geometry',()=>{
    const s=fresh();
    for(const args of [
        [0,0,0,0,0,0,0,0,0],[1,2,3,2,4,6,3,0,-1],[1,0,0,0,0,0,0,0,-2],
        [1,1,1,1,1,1,1,1,1],[2,-1,1,-1,4,2,.1,.25,3]
    ]){
        const a=mat(s,args),b=math(s,'pseudoinverse',[a]);
        const product=(x,y)=>math(s,'mul',[x,y]);
        for(const [x,y] of [[a,b],[b,a]]){
            const p=product(x,y),r=product(p,x);
            for(let i=0;i<3;i++)for(let j=0;j<3;j++){
                close(x['c'+j][xyz[i]],r['c'+j][xyz[i]]);
                close(p['c'+j][xyz[i]],p['c'+i][xyz[j]]);
            }
        }
    }
});

test('Hash functions fail closed when their type was stripped',()=>{
    const s=fresh();
    assert.throws(()=>s.numerics.call('math','hash',null,[{x:2,y:3}],'UInt32','float2'),/Missing float2 hash/);
    const summary=load('random');
    assert.equal(summary.draws,128*57);
    assert.equal(summary.matchedStates,summary.draws+summary.streams);
    assert.equal(summary.maximum.floats,0);
    assert.equal(summary.maximum.doubles,0);
    assert(summary.maximum.orientations<3e-7);
});
