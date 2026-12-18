import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateHouse,validateHouse67} from '../tools/house-reference.mjs';

const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));

test('source comparison checks original scripts, scenes and prefabs separately from changed materials and settings',()=>{
    const report=read('sample-imports');
    assert.equal(report.verifier,createHash('sha256').update(readFileSync('tools/verify-sample-import.py')).digest('hex'));
    const samples=report.samples;
    assert.deepEqual(samples.map(r=>[r.name,r.files,r.exact,r.scripts,r.scenes,r.prefabs,r.changedByType]),[
        ['Gem Hunter Match',453,448,34,6,46,{'.asset':2,'.mat':3}],
        ['Happy Harvest',959,947,71,4,97,{'.asset':3,'.mat':9}]
    ]);
    for(const r of samples){
        assert.match(r.packageSha256,/^[a-f0-9]{64}$/);
        assert.equal(r.missing,0);
        assert.equal(r.guidMismatches,0);
        assert.equal(r.exact+r.changed,r.files);
        assert.equal(r.exactByType['.cs'],r.scripts);
        assert.equal(r.exactByType['.unity'],r.scenes);
        assert.equal(r.exactByType['.prefab'],r.prefabs);
    }
});

test('the Unity 6.7 import retains every 1.62 game script, scene and prefab',()=>{
    const report=read('sample-imports67');
    assert.equal(report.verifier,createHash('sha256').update(readFileSync('tools/verify-sample-import.py')).digest('hex'));
    const game=report.samples.find(r=>r.name==='Happy Harvest');
    assert.deepEqual([game.files,game.exact,game.scripts,game.scenes,game.prefabs,game.changedByType],
        [920,909,68,4,97,{'.mat':9,'.asset':2}]);
    assert.equal(game.missing,0);
    assert.equal(game.guidMismatches,0);
    assert.equal(game.exact+game.changed,game.files);
    for(const [suffix,key] of [['.cs','scripts'],['.unity','scenes'],['.prefab','prefabs']])
        assert.equal(game.exactByType[suffix],game[key]);
});

test('Unity 6.7 and the matching signed Lens reproduce the same light failures and positive control',()=>{
    const record=validateHouse67();
    const proof=read('simulator/house67');
    assert.equal(record.unity,'6000.7.1f1');
    assert.throws(()=>validateHouse67({...record,macOS:record.editor},proof));
    assert.throws(()=>validateHouse67({...record,simulator:record.editor},proof));
    assert.throws(()=>validateHouse67(record,read('simulator/house')));
    assert.throws(()=>validateHouse(record,proof));
    assert.throws(()=>validateHouse67({...record,sample:read('house-reference').sample},proof));
    assert.throws(()=>validateHouse67(record,{...proof,checkpoints:proof.checkpoints.map(x=>x.replace('null null null ok','null null ok ok'))}));
});

test('the isolated light check covers both player-only exceptions and the successful control',()=>{
    validateHouse();
    const record=read('house-reference'),proof=read('simulator/house');
    assert.throws(()=>validateHouse({...record,macOS:record.editor},proof));
    assert.throws(()=>validateHouse({...record,simulator:record.editor},proof));
    assert.throws(()=>validateHouse({...record,sample:{...record.sample,scene:record.sample.script}},proof));
    assert.throws(()=>validateHouse({...record,source:{}},proof));
    assert.throws(()=>validateHouse(record,{...proof,checkpoints:proof.checkpoints.map(s=>s.replace('null null null ok','null null ok ok'))}));
    assert.throws(()=>validateHouse(record,{...proof,checkpoints:proof.checkpoints.filter(s=>!s.startsWith('House probe'))}));
    assert.equal(read('simulator/harvest-walk').status,'failed');
});
