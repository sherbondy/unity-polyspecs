import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifySamples} from '../tools/player-measures.mjs';
import {verifyViews} from '../tools/view-measures.mjs';
import {verifySequence} from '../tools/sequence-evidence.mjs';

const receipt=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
function rejects(record,verify,changes){
    for(const change of changes){
        const p=structuredClone(record);
        change(p,p.comparison);
        assert.throws(()=>verify(p),String(change));
    }
}

for(const [name,checks,count,exact] of [['hierarchy',146,503,148],['duration',63,2176,2176]]){
    test('same C# client in the macOS player and signed Lens, '+name,()=>{
        const proof=receipt(name);
        const r=verifySamples(proof);
        assert.deepEqual([r.checks,r.count,r.exact],[checks,count,exact]);
        rejects(proof,verifySamples,[
            p=>p.errors++,p=>p.warningCount++,p=>p.usage.reached=0,
            (_,q)=>q.sources={},
            (_,q)=>q.reference=q.reference.slice(4),
            (_,q)=>{
                const value=Buffer.from(q.simulator,'base64');
                value.writeFloatLE(value.readFloatLE(0)+1,0);
                q.simulator=value.toString('base64');
            }
        ]);
    });
}

test('one neutral stage, six complete games, seven levels and every frame interval through load and unload',()=>{
    const proof=receipt('sequence');
    const r=verifySequence(proof);
    assert.equal(r.levels.length,6);
    assert.equal(r.total,73);
    assert.equal(r.within,r.total);
    assert(r.maxPosition<=.04&&r.maxDegrees<=.25);
    const q=proof.comparison,all=q.microseconds;
    assert.equal(r.intervals,all.length);
    assert.equal(r.fps,Number((1e6*all.length/all.reduce((a,b)=>a+b,0)).toFixed(6)));
    assert.equal(r.p95Microseconds,all.toSorted((a,b)=>a-b)[Math.ceil(.95*all.length)-1]);
    assert.equal(r.peakMicroseconds,Math.max(...all));
    assert.equal(q.rows.at(-1).scene,'MazeLevel1');
    rejects(proof,verifySequence,[
        p=>p.signatureVerified=false,p=>p.checkpoints.pop(),
        (_,q)=>q.reference[1].finished++,(_,q)=>q.input.frames[2]++,
        (_,q)=>q.rows[0].score++,(_,q)=>q.rows.pop(),
        (_,q)=>q.rows.at(-1).scene='MazeLevel0',(_,q)=>q.rows[0].poses[1]+=1,
        (_,q)=>q.microseconds.shift(),(_,q)=>q.microseconds.reverse(),
        (_,q)=>q.microseconds[3]=0,(_,q)=>q.result.fps++,
        (_,q)=>q.sources['Runtime/SequenceCapture.cs']='changed'
    ]);
});

test('the compiled Cinemachine player uses its active camera order and records every viewport',()=>{
    const proof=receipt('relay');
    const r=verifyViews(proof);
    assert.deepEqual([r.images,r.views,r.selection],[60,69,69]);
    assert.equal(r.matched+r.misses.length,r.views);
    assert.equal(r.complete,20-new Set(r.misses.map(x=>x.scene)).size);
    assert.equal(proof.comparison.reference.length,20);
    rejects(proof,verifyViews,[
        p=>p.unity='6000.2.0f1',(_,q)=>q.sources={},
        (_,q)=>q.reference[0].file='Missing.unity',(_,q)=>q.input.frames[4]++,
        (_,q)=>q.rows[1].time+=1,(_,q)=>q.rows.pop(),(_,q)=>q.rows[0].views.pop(),
        (_,q)=>q.rows[0].image=null,(_,q)=>q.summary.matched++
    ]);
});
