import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const optional=(offset,kind,width)=>[width,'System.Nullable`1',[['hasValue',0,'Byte'],['value',offset,kind]]];

test('Default Nullable<T> remains empty after initobj through a marked local',()=>{
    const s=polyScene({v:1,nodes:[],pointers:{},int64:true},[]);
    const p=s.pointers,box={result:777},shape=optional(8,'Int64',16);
    const ref=p.mark(s.ref(box,'result'),shape);
    p.store(ref,JSON.parse(JSON.stringify(shape)),null);
    assert.equal(box.result,null);
    const ptr=p.local(ref);
    for(const n of [0,-54,987]){
        p.store(ptr,shape,n);
        assert.equal(s.i64.compare(box.result,n),0);
        assert.equal(p.load(ptr,'Byte'),1);
        assert.equal(s.i64.compare(s.get(p.reference(ptr,shape)),n),0);
        p.store(ptr,'Byte',0);
        assert.equal(box.result,null);
    }
});

test('Optional fields in packed records distinguish zero from missing data and respect neighboring fields',()=>{
    const s=polyScene({v:1,nodes:[],pointers:{},buffers:true},[]);
    const p=s.pointers,pt=optional(4,[8,'Vector2',[['x',0,'Single'],['y',4,'Single']]],12);
    const shape=[24,'Marker',[['tag',0,'Int32'],['p',4,pt],['key',16,optional(4,'Int32',8)]]];
    const ptr=p.stack(24);
    p.store(ptr,shape,{tag:52,p:{x:-1.25,y:2.5},key:0});
    const v=p.receiver(ptr,shape);
    assert.equal(v.tag,52);assert.equal(v.p.x,-1.25);assert.equal(v.p.y,2.5);
    assert.equal(v.key,0);
    v.p=null;
    assert.equal(v.p,null);assert.deepEqual([...p.bytes(p.add(ptr,4),12)],Array(12).fill(0));
    assert.equal(v.key,0);assert.equal(v.tag,52);
    v.p={x:7,y:8};v.key=null;
    const r=p.load(ptr,shape);
    assert.equal(r.p.x,7);assert.equal(r.p.y,8);assert.equal(r.key,null);
    assert.throws(()=>p.load(p.add(ptr,20),pt));
});
