import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMetadata} from '../tools/metadata-evidence.mjs';
import {polyScene} from '../tools/runtime.mjs';

test('Unity and Lens agree on CLR field order, integer widths, constructor selection and attribute execution',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/metadata.json'));
    assert.equal(verifyMetadata(proof),0);
    for(const k of [26,34,118,140,182,206,211,223]){
        const copy=structuredClone(proof);
        const bytes=Buffer.from(copy.comparison.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(k*4)+1,k*4);
        copy.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyMetadata(copy),/measurement/);
    }
    const stale=structuredClone(proof);
    delete stale.comparison.sources['Runtime/MetadataTrial.cs'];
    assert.throws(()=>verifyMetadata(stale));
});

test('name lookups are restricted to player metadata and constructor errors retain their managed type',()=>{
    const r='System.Reflection.',s=polyScene({v:1,nodes:[],types:{
        $members:{Box:{type:'Box',fields:[{name:'Name',flags:20,attributes:6,shape:['System.String',0],
            slot:'Name',owner:'Box',token:12,fieldType:'System.String'}],ctors:[{params:[],id:0,public:true}]}},
        $typeFacts:{Box:{base:'System.Object'}},$reflection:{}
    },valueContracts:true},[S=>{throw S.exception('Thrown by constructor','System.InvalidOperationException')}],{});
    for(const key of ['toString','constructor','__proto__','prototype','id','$type']){
        assert.equal(s.call('System.Type','GetField','Box',[key]),null);
        assert.equal(s.call('System.Type','GetField',key,['Name']),null);
    }
    const field=s.call('System.Type','GetField','Box',['NAME',21]);
    const object={$type:'Box',Name:'Ok'};
    assert.equal(s.call(r+'FieldInfo','GetValue',field,[object]),'Ok');
    assert.throws(()=>s.call(r+'FieldInfo','GetValue',{...field,slot:'$type'},[object]),e=>e.$type===r+'TargetException');
    assert.throws(()=>s.call('System.Activator','CreateInstance',null,['Box']),e=>e.$type===r+'TargetInvocationException');
    assert.throws(()=>s.call('System.Activator','CreateInstance',null,['Absent']),e=>e.$type==='System.MissingMethodException');
});
