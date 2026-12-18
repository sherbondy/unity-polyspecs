import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';
import {requireComparison} from '../tools/simulator-receipt.mjs';

const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));
const reference=read('Fixtures/entity/reference');
function trial(){
    return play('../Validation/Fixtures/entity');
}

test('Unity 6.7 compiles EntityId value semantics and looks up objects through native lists and spans',()=>{
    const {state:s,tick,script,logs}=trial();
    const c=script('EntityTrial');
    tick(8);
    assert.equal(s.doc.entityBits,64);
    assert(Number.isInteger(s.doc.types.$entityHash));
    const actual={checks:c.checks,summary:c.summary,consistent:c.objectHash===c.keyHash,
        alternateHash:c.alternateHash,written:c.written,hexadecimal:c.hexadecimal,formatted:c.formatted};
    const {unity,...observed}=reference;
    assert.match(unity,/^6000\.7\./);
    assert.deepEqual(actual,observed);
    assert.equal(actual.checks,34);
    assert.equal(actual.consistent,true);
    assert(!logs?.some(line=>/FAULT|Exception/.test(line)));
    const proof=requireComparison(read('simulator/entity'),'entity','entity');
    assert.equal(proof.unity,unity);
    assert(proof.checkpoints.includes('EntityId | '+actual.checks+' checks, hash '+
        actual.alternateHash+', '+actual.formatted+' PASS'));
});

test('EntityId lookup rejects a stale high word even if the low word matches a live object',()=>{
    const {state:s,tick}=trial();
    tick(2);
    const obj=s.component(s.find('Directory'),'GameObject');
    const id=s.call('Object','GetEntityId',obj,[]);
    const get=entity=>s.call('Resources','EntityIdToObject',null,[entity]);
    assert.equal(get(id),obj);
    assert.equal(get({...id}),obj);
    for(const word of [1,256,0x100000,0x200000,0x200001,0x7fffffff,0x80000000,0xffffffff]){
        const raw=s.i64.make(id.m_rawData,word);
        const key={...id,m_rawData:raw};
        assert.equal(get(key),null);
        assert.equal(s.call('Resources','EntityIdIsValid',null,[key]),0);
    }
    assert.equal(get(id),obj);
});
