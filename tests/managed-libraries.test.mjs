import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyDigest} from '../tools/digest-evidence.mjs';

const path='Playground/Packages/com.polyspecs.bridge/';
const read=file=>readFileSync(file,'utf8');

test('the installed precompiled libraries execute their IL and agree with Unity for all 28 input sizes',()=>{
    const p=JSON.parse(read('Validation/simulator/digest.json'));
    assert.equal(verifyDigest(p),0);
    for(const name of Object.keys(p.libraries)){
        const q=structuredClone(p);
        q.libraries[name].entries.find(r=>r[1]>0)[1]--;
        assert.throws(()=>verifyDigest(q));
        q.libraries[name].sha256='1'.repeat(64);
        assert.throws(()=>verifyDigest(q));
    }
    for(const i of [12,44,122,142,159,235,348,1255,2169]){
        const q=structuredClone(p),b=Buffer.from(q.comparison.simulator,'base64');
        b.writeFloatLE(b.readFloatLE(4*i)+1,4*i);
        q.comparison.simulator=b.toString('base64');
        assert.throws(()=>verifyDigest(q));
    }
    for(const folder of ['Runtime~/','Editor/']){
        for(const file of readdirSync(path+folder).filter(f=>/\.(?:js|cs|json)$/.test(f))){
            assert.doesNotMatch(read(path+folder+file),/System\.IO\.Hashing|XxHash(?:32|64|128|3)\b/);
        }
    }
});

test('fixed inline arrays keep full storage when a structure is copied or nested inside another',()=>{
    const s=polyScene({v:1,nodes:[],i64:true,pointers:{},constantBlobs:['AQMEBQ==']},[],{
        bytes:v=>Uint8Array.from(Buffer.from(v,'base64'))});
    const p=s.pointers,blob=p.constant(0);
    assert.equal(p.load(blob,'UInt32'),0x05040301);
    assert.throws(()=>p.store(blob,'Byte',7));
    assert.throws(()=>p.load(p.add(blob,3),'UInt16'));
    const fixed=[28,'Inline',[['first',0,'UInt16']],true];
    const group=[32,'Group',[['top',0,'UInt32'],['data',4,fixed]]];
    const v=p.stack(64);
    p.store(v,'UInt32',517);
    const r=p.receiver(v,group).data;
    p.store(p.add(r.$fields.first,26),'UInt16',0x3104);
    const copy=s.val(p.load(v,group));
    p.store(p.add(v,32),group,copy);
    p.store(p.add(v,30),'UInt16',0);
    assert.equal(p.load(p.add(v,32),'UInt32'),517);
    assert.equal(p.load(p.add(v,62),'UInt16'),0x3104);
});

test('resource lookup respects assembly identity, culture fallback, disposal and per-Lens switches',()=>{
    const spec={owners:{Widget:['Library','Game.Widget']},catalog:{
        'Library/Game.Widget':{Key:'neutral',N:['Int32',7],Code:['Unsupported','user type']},
        'Library/Game.Widget.fr':{Key:'bonjour'},
        'Other/Game.Widget':{Key:'other'}
    }};
    const build=()=>polyScene({v:1,nodes:[],types:{},valueContracts:true,managedResources:spec},[]).managedResources;
    const invoke=build(),m=invoke('ResourceManager','.ctor',null,['Widget']);
    const call=(name,...args)=>invoke('ResourceManager',name,m,args);
    const fr={culture:{name:'fr-CA'}};
    assert.equal(call('GetString','Key',fr),'bonjour');
    assert.equal(call('GetString','key'),null);
    call('set_IgnoreCase',true);
    assert.equal(call('GetString','key'),'neutral');
    assert.equal(call('GetObject','N',fr).value,7);
    assert.throws(()=>call('GetString','N'));
    assert.throws(()=>call('GetObject','Code'));
    const set=call('GetResourceSet',fr,true,true);
    assert.equal(invoke('ResourceSet','GetString',set,['Key']),'bonjour');
    call('ReleaseAllResources');
    assert.throws(()=>invoke('ResourceSet','GetString',set,['Key']));
    assert.equal(call('GetResourceSet',fr,false,false),null);
    assert.equal(call('GetString','Key',fr),'bonjour');
    invoke('AppContext','SetSwitch',null,['enabled',true]);
    const owner=[0],target={$ref:true,owner,key:0};
    assert(invoke('AppContext','TryGetSwitch',null,['enabled',target]));
    assert.equal(owner[0],1);
    assert(!build()('AppContext','TryGetSwitch',null,['enabled',target]));
    assert.equal(owner[0],0);
});
