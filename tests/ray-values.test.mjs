import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {polyMath,polyScene} from '../tools/runtime.mjs';
import {verifyRayValues} from '../tools/ray-values.mjs';

const values=obj=>Object.values(obj);
for(const [name,dim] of [['Ray2D',2],['Ray',3]]){
    test(name+' getters, setters and both constructors snapshot the input storage',()=>{
        const s=polyScene({v:1,nodes:[]},[]),obj={},out=s.ref(obj,'line',s.zero(name));
        const vec=dim===2?s.v2:s.v,call=(op,...args)=>s.call(name,op,out,args);
        assert.deepEqual(values(call('GetPoint',-3)),values(vec()));
        const pos=s.ref(obj,'p',vec(3,-7,5)),dir=s.ref(obj,'d',vec(3,4,0));
        call('.ctor',pos,dir);
        const first=s.vectorValue(call('get_direction'),dim);
        const unit=values(vec(Math.fround(.6),Math.fround(.8),0));
        assert.deepEqual(values(first),unit);
        s.write(dir,vec(0,-3,0));
        s.get(pos).x=17;
        let snapshot=s.val(s.get(out));
        call('get_origin').x=-7;
        call('get_direction').x=-2;
        assert.deepEqual(values(call('get_origin')),values(vec(3,-7,5)));
        assert.deepEqual(values(call('get_direction')),unit);
        call('set_origin',s.get(pos));
        call('set_direction',s.get(dir));
        assert.deepEqual(values(snapshot.origin),values(vec(3,-7,5)));
        assert.deepEqual(values(snapshot.direction),unit);
        assert.deepEqual(values(call('GetPoint',-1.75)),values(vec(17,-5.25,5)));
        s.get(pos).x=-99;
        assert.equal(call('get_origin').x,17);
        const value=s.call(name,'.ctor',null,[s.get(pos),s.get(dir)]);
        s.get(pos).x=0;
        assert.equal(value.origin.x,-99);
        assert.equal(value.direction.y,-1);
        assert.equal(values(value.direction).length,dim);
    });
    test(name+' uses the same direction cutoff as its Unity vector type',()=>{
        const s=polyScene({v:1,nodes:[]},[]),m=polyMath(),line=s.zero(name);
        const vec=dim===2?s.v2:s.v;
        const call=(op,...args)=>s.call(name,op,line,args);
        for(const x of [0,1e-6,1e-5,1.01e-5,-1.01e-5,3.25]){
            const d=vec(x,0,0);
            call('set_direction',d);
            const expected=values(m.vector('Vector'+dim,'get_normalized',d,[]));
            assert.deepEqual(values(call('get_direction')),expected);
            assert.deepEqual(values(call('GetPoint',3)),values(vec(Math.abs(x)>1e-5?3*Math.sign(x):0,0,0)));
        }
    });
}

test('GetPoint narrows the planar sum once, in line with the Unity 6.7 player loop',()=>{
    const s=polyScene({v:1,nodes:[]},[]),o=s.v2(-1.25,.625),d=s.v2(-2,2);
    const line=s.call('Ray2D','.ctor',null,[o,d]);
    const point=s.call('Ray2D','GetPoint',line,[-27*.09375]);
    assert.equal(point.x,.5398640036582947);
    assert.equal(point.y,Math.fround(.625+line.direction.y*(-27*.09375)));
});

test('Signed Lens and Unity Play Mode agree on stored rays, copies and culture-specific labels',()=>{
    const read=()=>JSON.parse(readFileSync(new URL('../Validation/simulator/rayvalues.json',import.meta.url)));
    const proof=read();
    assert.match(proof.unity,/^6000\.7\./);
    assert.equal(verifyRayValues(proof),0);
    const change=(index,n)=>{
        const r=read(),data=Buffer.from(r.comparison.simulator,'base64');
        data.writeFloatLE(n,4*index);
        r.comparison.simulator=data.toString('base64');
        assert.throws(()=>verifyRayValues(r));
    };
    change(11,0);
    change(791+10,.999);
    change(2390,20);
});
