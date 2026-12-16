import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyAssigned,verifyStress} from '../tools/assigned-lights.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../Validation/'+name+'.json',import.meta.url)));
const study=()=>[read('farm-assigned'),read('farm'),read('simulator/assigned-scenes'),
    read('simulator/assigned-walk'),read('sample-pairs').find(p=>p.key==='farm')];

test('The house lighting control keeps the original game methods and uses two separate signed Lenses',()=>{
    assert.equal(verifyAssigned(),true);
    const [variant,source]=study();
    assert.equal(source.errors,source.rows.reduce((n,row)=>n+row.errors,0));
    assert(source.errors>0);
    assert(!Object.hasOwn(source,'control'));
    assert.deepEqual(variant.rows.map(r=>r.milestones),source.rows.map(r=>r.milestones));
});

test('The assigned run cannot borrow a passing observation, script, signature or sample from another build',()=>{
    for(const change of [
        ([r])=>r.control.inputs.observation='0'.repeat(64),
        ([r])=>r.control.sample.scene='f'.repeat(64),
        ([r])=>r.control.fields.pop(),
        ([r,s])=>r.sha256=s.sha256,
        ([,s])=>s.control={},
        ([,,r])=>r.signatureVerified=false,
        ([,,r])=>r.packageBytes=25000001,
        ([,,,r])=>r.packageId='dev.polyspecs.trial.mainmenu',
        ([,,,r])=>r.packageSha256='9'.repeat(64),
        ([,,,r])=>r.scriptSha256='0'.repeat(64),
        ([,,,,p])=>p.methods='6'.repeat(64),
        ([,,,,p])=>p.observer='7'.repeat(64)
    ]){
        const runs=study();
        change(runs);
        assert.throws(()=>verifyAssigned(...runs),assert.AssertionError);
    }
});

test('Every input stage, cadence and restored inventory is required, with zero callback exceptions',()=>{
    for(const change of [
        ([r])=>r.rows.pop(),
        ([r])=>r.rows[0].phases.splice(1,1),
        ([r])=>r.rows[1].errors++,
        ([r])=>r.rows[2].exceptions.push({kind:'ManagedException'}),
        ([r])=>r.rows[3].milestones.pop(),
        ([r])=>r.rows[2].milestones.reverse(),
        ([r])=>r.terrain.maxVertexToEdge=1,
        ([,,,r])=>r.checkpoints.pop(),
        ([,,,r])=>r.errors++,
        ([,,,r])=>r.status='failed'
    ]){
        const runs=study();
        change(runs);
        assert.throws(()=>verifyAssigned(...runs),assert.AssertionError);
    }
});

test('A stalled scene load and seven slow clocks restore the same harvest from the signed lighting control',()=>{
    assert.equal(verifyStress(),true);
    for(const change of [
        d=>d.sha256=read('farm').sha256,
        d=>d.control.observer='9'.repeat(64),
        d=>d.rows[0].stallFrame=0,
        d=>d.rows[0].stallFrame=d.rows[0].milestones[0].frame+1,
        d=>d.rows[0].stallSeconds=1,
        d=>d.rows.pop(),
        d=>d.rows[2].seconds+=.01,
        d=>d.rows[4].milestones[2].event='Harvested 1 items through dual-hand input PASS',
        d=>d.rows[7].milestones.pop(),
        d=>d.rows[1].errors++,
        d=>d.rows[6].hz=5
    ]){
        const row=read('farm-stress');
        change(row);
        assert.throws(()=>verifyStress(row),assert.AssertionError);
    }
});
