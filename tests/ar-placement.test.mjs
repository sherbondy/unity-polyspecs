import test from 'node:test';
import assert from 'node:assert/strict';
import {cases,surfaceResults} from '../tools/ar-placement.mjs';
import {verifyTideBell,verifyImportedTide} from '../tools/tide-bell.mjs';

test('AR placement covers four real input paths and an independent anchor lifecycle',()=>{
    const data=surfaceResults();
    assert.deepEqual(data.map(r=>r.label),['surface-single','surface-multiple','surface-events','surface-anchors','surface-cycle']);
    assert.equal(data.slice(0,-1).reduce((n,r)=>n+r.comparison.records[0].placements.length,0),12);
    const last=data.at(-1).comparison;
    assert.equal(last.outcome,last.records.at(-1).error?'storage only, localization incomplete':'same-session poses observed');
    for(const {comparison:c} of data){
        assert.equal(c.hardware,false);
        assert.equal(c.entries.length,c.full.count);
        assert.equal(c.play.count,c.full.count-24);
    }
});

test('placement and storage receipts reject altered scripts, camera samples, frame times and pose claims',()=>{
    const records=surfaceResults();
    const bad=(kind,change)=>{
        const copy=structuredClone(records);
        const target=copy[cases.indexOf(kind)];
        change(target.comparison.records.at(-1),target.comparison,target);
        assert.throws(()=>surfaceResults(name=>copy[cases.indexOf(name)]));
    };
    bad('single',r=>r.viewer--);
    bad('single',r=>r.readback[4]=0);
    bad('events',r=>r.placements[2][2]*=-1);
    bad('multiple',r=>r.placements[1][1]=1);
    bad('anchors',(_,c)=>c.behaviours.pop());
    bad('cycle',(_,c)=>c.hardware=true);
    bad('cycle',r=>r.isolated=0);
    bad('cycle',r=>r.cleanup=0);
    bad('cycle',r=>r.restoredFrames=25);
    bad('cycle',r=>r.addedWait=0);
    bad('cycle',r=>r.anchorId='private');
    bad('cycle',(_,c)=>c.outcome='hardware');
    bad('cycle',(_,c)=>c.records.splice(1,c.records.length-2));
    bad('cycle',(_,c)=>c.records[1].frame=0);
    bad('cycle',(_,c)=>c.records[1].faults++);
    bad('cycle',(_,c)=>c.entries.pop());
    bad('anchors',(_,c)=>c.entries[40][0]++);
    bad('anchors',(_,c)=>c.play.meetsP95=!c.play.meetsP95);
    bad('multiple',(_,c)=>c.revision='unlocked');
    bad('multiple',(_,c)=>delete c.sources['Interop/ARTableTrace.js']);
    bad('events',(_,c,r)=>r.signatureVerified=false);
});

test('the Package Manager replay has its own capture and installed archive identities',()=>{
    const source=verifyTideBell(),imported=verifyImportedTide();
    assert.notDeepEqual(source.comparison.entries,imported.comparison.entries);
    assert.deepEqual(source.comparison.sources,imported.comparison.sources);
    assert.equal(source.scriptSha256,imported.scriptSha256);
    const a=source.comparison.install,b=imported.comparison.install;
    assert.equal(a.version,b.version);
    assert.equal(a.source,'embedded');
    assert.equal(b.source,'local-tarball');
    for(const [proof,verify] of [[source,verifyTideBell],[imported,verifyImportedTide]]){
        const wrong=structuredClone(proof);
        wrong.comparison.install.source='registry';
        assert.throws(()=>verify(wrong));
    }
    assert.throws(()=>verifyTideBell(imported));
    assert.throws(()=>verifyImportedTide(source));
    for(const id of Object.keys(imported.comparison.install.archives)){
        const changed=structuredClone(imported);
        delete changed.comparison.install.archives[id];
        assert.throws(()=>verifyImportedTide(changed));
    }
});
test('Tide Bell verifies both rounds, the restart, all seven input edges and both clocks',()=>{
    const original=verifyTideBell();
    assert.equal(original.comparison.replay.wins.length,2);
    assert.equal(original.comparison.play.count+24,original.comparison.replay.intervals);
    function bad(edit){
        const proof=structuredClone(original);
        edit(proof.comparison.replay,proof.comparison,proof);
        assert.throws(()=>verifyTideBell(proof));
    }
    bad(r=>r.wins.pop());
    bad(r=>r.arrivals[2]--);
    bad(r=>r.presses[3][1]=1);
    bad(r=>r.presses[3][0]++);
    bad(r=>r.frame++);
    bad((_,c)=>c.entries.pop());
    bad((_,c)=>c.full.count--);
    bad((_,c)=>c.play.frameMs.p95=0);
    bad((_,c)=>c.play.tickMs.p95=0);
    bad((_,c)=>c.hardware=true);
    bad((_,c)=>delete c.sources['Validation/Interop/TideBellTrace.js']);
    bad((_,c,r)=>r.packageId='dev.polyspecs.samples.tidebell.tracked');
});
