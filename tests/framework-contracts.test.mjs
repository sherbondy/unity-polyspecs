import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyFramework} from '../tools/framework-evidence.mjs';
import {polyScene} from '../tools/runtime.mjs';

test('player class-library IL, bytes and view semantics agree exactly with the simulator',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/framework.json'));
    assert.equal(verifyFramework(proof),0);
    for(const k of [1,201,258,1138,1290,1307,1526,1569]){
        const copy=structuredClone(proof);
        const bytes=Buffer.from(copy.comparison.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(k*4)+1,k*4);
        copy.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyFramework(copy),/measurement/);
    }
});

test('Guid storage, formatting, strict conversions and explicit entropy provider',()=>{
    const s=polyScene({v:1,nodes:[],guids:true,valueContracts:true,types:{}},[],
        {random:n=>Uint8Array.from({length:n},(_,i)=>255-i)});
    const call=(n,x,...args)=>s.call('System.Guid',n,x,args);
    const g=call('NewGuid',null);
    assert.equal(g.id,'fcfdfeff-fafb-48f9-b7f6-f5f4f3f2f1f0');
    for(const style of ['B','N','D','P','X']){
        const text=call('ToString',g,style);
        assert.equal(call('ParseExact',null,text.toUpperCase(),style).id,g.id);
        assert.equal(call('Equals',g,s.boxes.wrap('System.Guid',g)),1);
        assert.equal(s.boxes.label(s.boxes.wrap('System.Guid',g),style),text);
    }
    const bytes=call('ToByteArray',g);
    bytes[0]=0;
    assert.notEqual(call('.ctor',null,bytes).id,g.id);
    const rejects=type=>e=>e.$type==='System.'+type;
    assert.throws(()=>call('.ctor',null,[1]),rejects('ArgumentException'));
    assert.throws(()=>call('Parse',null,null),rejects('ArgumentNullException'));
    assert.throws(()=>call('ParseExact',null,g.id,'N'),rejects('FormatException'));
    assert.throws(()=>call('Parse',null,'{0x1,0x2,0x3,{0x4,0x5,0x6,0x7,0x8,0x9,0xa,0x100}}'),rejects('FormatException'));
    assert.throws(()=>call('ToString',g,'q'),rejects('FormatException'));
    assert.throws(()=>call('CompareTo',g,'invalid'),rejects('ArgumentException'));
    const empty=polyScene({v:1,nodes:[],guids:true},[],{});
    assert.throws(()=>empty.guids.call('NewGuid',null,[]),rejects('PlatformNotSupportedException'));
});
