import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {compareTrace} from '../tools/package-traces.mjs';

const int='System.Int32',chars='System.Char',segment='System.ArraySegment`1',span='System.Span`1',memory='System.Memory`1';
const invalid=name=>e=>e.$type==='System.'+name;
function setup(){
    const s=polyScene({v:1,nodes:[],collections:true,valueContracts:true,comparisons:true,spans:true},[]);
    const call=(type,key=int)=>(member,target,...args)=>s.spans(type,member,target,args,key,0);
    const extensions=(name,...args)=>call('System.MemoryExtensions')(name,null,...args);
    return {s,seg:call(segment),view:call(span),mem:call(memory),extensions,call};
}

test('public task and buffer programs execute the installed library across both kinds of compiler-generated iterator',()=>{
    for(const id of ['buffers','streams']){
        const proof=JSON.parse(readFileSync('Validation/simulator/pkg-'+id+'.json'));
        assert.equal(compareTrace(id,proof).max,0);
        assert(proof.comparison.dependencyMethods>0);
    }
});

test('array segment copies retain storage identity through boxes, enumeration, slicing and interface writes',()=>{
    const {s,seg}=setup();
    const data=[3,1,4,1,5,9],middle=seg('.ctor',null,data,1,3),copy=s.val(middle);
    seg('set_Item',copy,1,21);
    assert.equal(seg('get_Array',copy),data);
    assert.equal(seg('Equals',middle,s.boxes.wrap(segment,copy)),1);
    assert.equal(seg('Equals',middle,seg('.ctor',null,data.slice(),1,3)),0);
    const box=s.boxes.wrap(segment,copy);
    const api=(op,...args)=>s.collections.call('System.Collections.Generic.IList`1',op,box,args,0);
    api('set_Item',0,8);
    assert.equal(api('get_Count'),3);
    assert.deepEqual([...s.collections.items(box)],[8,21,1]);
    assert.throws(()=>api('Clear'),invalid('NotSupportedException'));
    assert.throws(()=>api('Insert',2,1),invalid('NotSupportedException'));
    const e=api('GetEnumerator');
    const step=op=>s.collections.call('System.Collections.IEnumerator',op,e,[]);
    assert.throws(()=>step('get_Current'),invalid('InvalidOperationException'));
    assert.equal(step('MoveNext'),1);assert.equal(step('get_Current'),8);
    data[2]=100;
    assert.equal(step('MoveNext'),1);assert.equal(step('get_Current'),100);
    assert.equal(step('MoveNext'),1);assert.equal(step('MoveNext'),0);
    assert.throws(()=>step('get_Current'),invalid('InvalidOperationException'));
    step('Reset');assert.equal(step('MoveNext'),1);
    assert.equal(step('get_Current'),8);
    const blank=s.zero(segment);
    assert.equal(seg('get_Count',blank),0);
    assert.throws(()=>seg('Slice',blank,0),invalid('InvalidOperationException'));
    assert.throws(()=>seg('get_Item',middle,-1),invalid('ArgumentOutOfRangeException'));
    assert.equal(seg('op_Inequality',null,blank,seg('get_Empty',null)),1);
});

test('overlapping copies have memmove semantics for all source and destination intervals in an eight-element array',()=>{
    const {s,seg,mem,view,extensions}=setup();
    for(let n=0;n<=8;n++)for(let a=0;a<=8-n;a++)for(let b=0;b<=8-n;b++){
        const data=Array.from({length:8},(_,i)=>i+1),want=data.slice();
        want.copyWithin(b,a,a+n);
        const from=mem('op_Implicit',null,seg('.ctor',null,data,a,n));
        const to=mem('Slice',mem('.ctor',null,data),b,n);
        const shift=[42],expected=n>0&&Math.abs(b-a)<n;
        assert.equal(extensions('Overlaps',mem('get_Span',from),mem('get_Span',to),s.ref(shift,0)),+expected);
        assert.equal(shift[0],expected?b-a:0);
        assert.equal(mem('TryCopyTo',from,to),1);
        assert.deepEqual(data,want);
        if(n>0){
            const dest=mem('Slice',to,0,n-1);
            assert.equal(mem('TryCopyTo',from,dest),0);
            assert.deepEqual(data,want);
            assert.throws(()=>mem('CopyTo',from,dest),invalid('ArgumentException'));
        }
    }
    assert.throws(()=>view('get_Item',view('.ctor',null,[1,2]),2),invalid('IndexOutOfRangeException'));
});

test('read-only strings preserve UTF-16 offsets and marshal back to the original source',()=>{
    const {s,call}=setup();
    const mem=call('System.ReadOnlyMemory`1',chars),view=call('System.ReadOnlySpan`1',chars);
    const value='🪐Orbit🪐';
    const inside=mem('AsMemory',null,value,2,5),text=mem('get_Span',inside);
    assert.equal(view('ToString',text),'Orbit');
    assert.equal(mem('get_Length',mem('AsMemory',null,value)),9);
    const output=[null,0,0],refs=output.map((_,i)=>s.ref(output,i));
    const marshal=call('System.Runtime.InteropServices.MemoryMarshal',chars);
    assert.equal(marshal('TryGetString',null,inside,...refs),1);
    assert.deepEqual(output,[value,2,5]);
    assert.equal(marshal('TryGetArray',null,inside,refs[0]),0);
    assert.equal(output[0].values,null);
    const extensions=call('System.MemoryExtensions',chars);
    assert.equal(extensions('Equals',null,text,view('AsSpan',null,'ORBIT'),5),1);
    assert.equal(extensions('IsWhiteSpace',null,view('AsSpan',null,'\u0085\u00a0')),1);
    assert.equal(extensions('IsWhiteSpace',null,view('AsSpan',null,'\ufeff')),0);
});

test('array pools reuse cleared buckets without returning the same buffer to two callers',()=>{
    const {call}=setup(),api=call('System.Buffers.ArrayPool`1');
    const pool=api('Create',null,100,2);
    assert.notEqual(pool,api('get_Shared',null));
    assert.equal(api('get_Shared',null),api('get_Shared',null));
    assert.notEqual(api('get_Shared',null),call('System.Buffers.ArrayPool`1',chars)('get_Shared',null));
    assert.throws(()=>api('Rent',pool,-1),invalid('ArgumentOutOfRangeException'));
    const data=api('Rent',pool,21);data[4]=55;
    api('Return',pool,data,true);
    assert.throws(()=>api('Return',pool,data,true),invalid('ArgumentException'));
    const next=api('Rent',pool,21);
    assert.equal(data,next);assert.equal(next[4],0);
    assert.notEqual(next,api('Rent',pool,21));
    assert.throws(()=>api('Return',pool,[1,2,3],false),invalid('ArgumentException'));
});
