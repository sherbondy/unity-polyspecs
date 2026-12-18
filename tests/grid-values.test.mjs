import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
import {verifyCoordinate} from '../tools/coordinate-evidence.mjs';

test('signed grid loops preserve negative extents, wraparound and typed collection semantics',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/coordinate.json'));
    assert.equal(verifyCoordinate(proof),0);
    const data=Buffer.from(proof.comparison.simulator,'base64');
    data.writeFloatLE(19,18*4);
    proof.comparison.simulator=data.toString('base64');
    assert.throws(()=>verifyCoordinate(proof));
    // Matching traces with the same incorrect width must fail as well.
    proof.comparison.reference=proof.comparison.simulator;
    assert.throws(()=>verifyCoordinate(proof));
});

const {ar,v,q}=polyMath();
const reference=JSON.parse(readFileSync('Validation/Fixtures/grid/reference.json'));
test('Grid cells, signed coordinates, copies, ray and transforms agree with the same C# running in Unity',()=>{
    const app=play('../Validation/Fixtures/grid');
    app.tick(2);
    const g=app.script('GridValueProbe');
    for(const [key,wanted] of Object.entries(reference)){
        const value=key==='leaf'?app.script('ResourceProbe').nested.$node.name:key==='marker'?g.marker.$node.name:g[key];
        if(Array.isArray(wanted))assert(ar(value).every((n,i)=>Math.abs(n-wanted[i])<1e-5),key);
        else if(typeof wanted==='number')assert(Math.abs(value-wanted)<1e-5,key);
        else if(typeof wanted==='boolean')assert.equal(!!value,wanted,key);
        else assert.equal(value,wanted,key);
    }
    assert.equal(g.total,36);
});
test('Resources are reachable through prefab code, share identity and return a fresh array for LoadAll',()=>{
    const {state:s}=play('../Validation/Fixtures/grid');
    const one=path=>s.call('Resources','Load',null,[path],'GameObject');
    const all=()=>s.call('Resources','LoadAll',null,['PolySpecsGridProbe'],'GameObject');
    const a=one('PolySpecsGridProbe/Marker');
    assert(a.$node.prefab);
    assert.equal(one('PolySpecsGridProbe/Marker'),a);
    assert.equal(one('PolySpecsNestedProbe/Leaf').$node.name,'Leaf');
    const group=all();
    assert.equal(group.length,2);assert(group.includes(a));
    group.length=0;
    assert.equal(all().length,2);
    assert.equal(one('missing'),null);
});
test('Matrix operations preserve column ordering, return zero for a singular inverse and reject invalid indices',()=>{
    const {state:s}=play('../Validation/Fixtures/grid');
    const call=(name,self,...args)=>s.call('Matrix4x4',name,self,args);
    const m=call('TRS',null,v(2,4,6),q(),v(2,2,2));
    assert.deepEqual(Array.from(ar(call('GetColumn',m,3))),[2,4,6,1]);
    assert.equal(call('get_Item',m,12),2);
    assert.deepEqual(Array.from(ar(call('GetRow',m,1))),[0,2,0,4]);
    assert.equal(call('get_isIdentity',call('op_Multiply',null,m,call('get_inverse',m))),1);
    assert.equal(call('get_inverse',call('Scale',null,v(0,2,1))).m11,0);
    assert.throws(()=>call('get_Item',m,4,1),/bounds/);
});

test('RectInt wraps endpoints before ordering, then mutates one edge in place',()=>{
    const S=play('../Validation/Fixtures/grid').state;
    for(const [w,min,max] of [[7,5,12],[-7,-2,5],[-2147483648,-2147483643,5],[2147483647,-2147483644,5]]){
        const data=[{x:5,y:5,width:w,height:w}];
        const change=(name,...args)=>S.call('RectInt',name,S.ref(data,0),args);
        assert.equal(change('get_xMin'),min);
        assert.equal(change('get_xMax'),max);
        assert.equal(change('get_yMin'),min);
        assert.equal(change('get_yMax'),max);
        change('set_xMin',3);
        change('set_yMax',3);
        assert.deepEqual([data[0].x,data[0].width,data[0].y,data[0].height],[3,max-3,5,-2]);
        change('SetMinMax',{x:-2147483648,y:2147483647},{x:2147483647,y:-2147483648});
        assert.deepEqual([data[0].x,data[0].width,data[0].y,data[0].height],[-2147483648,-1,2147483647,1]);
    }
    const rect=[{x:1.25,y:3,width:6.5,height:.75}];
    S.call('Rect','set_xMin',S.ref(rect,0),[-2]);
    assert.equal(rect[0].width,9.75);
});
