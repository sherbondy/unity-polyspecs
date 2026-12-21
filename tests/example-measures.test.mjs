import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyExample} from '../tools/example-measures.mjs';

const read=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
const reject=(label,change)=>{
    const proof=read(label);
    change(proof.comparison,proof);
    assert.throws(()=>verifyExample(proof));
};

test('The project script sets, inputs and timing windows are pinned',()=>{
    for(const [label,n] of [['patterns',2124],['bricktiles',216],['tilepalette',216],['digtiles',216],['cascade',180]]){
        const m=verifyExample(read(label));
        assert.equal(m.timing.intervals,n);
        assert(Number.isFinite(m.timing.fps)&&m.timing.p95<=m.timing.worst);
        for(const change of [
            q=>delete q.sources['Editor/ExampleTrials.cs'],
            q=>q.microseconds.shift(),
            q=>q.microseconds[1]=0,
            q=>q.project.onlyEditorGuards++,
            q=>q.project.commit='main',
            q=>q.reference=q.reference.slice(1),
            (q,p)=>p.warningCount++,
            (q,p)=>p.packageId='dev.polyspecs.tests.placeholder'
        ])reject(label,change);
    }
});
test('All original game visits, command paths and health states agree',()=>{
    const m=verifyExample(read('patterns'));
    assert.deepEqual([m.presses,m.actions,m.movement,m.health,m.numbers,m.strings],[34,65,28,31,686,232]);
    reject('patterns',q=>q.visits[1][2]=4);
    reject('patterns',q=>q.visits[17][4]=0);
    reject('patterns',q=>q.simulator[4]=q.simulator[4].replace('Redo','Undo'));
    reject('patterns',q=>q.simulator[9]=q.simulator[9].replace(';',','));
    reject('patterns',q=>q.simulator[59]=q.simulator[59].replace('Good','Bad'));
    reject('patterns',q=>q.simulator[59]=q.simulator[59].replace('95','96'));
});
test('Every tile and sprite contributes to the per-frame digest',()=>{
    const games=['bricktiles','tilepalette','digtiles'];
    const counts=games.map(label=>verifyExample(read(label)));
    assert.equal(counts.reduce((s,x)=>s+x.shots,0),69);
    assert.equal(counts.reduce((s,x)=>s+x.cells,0),14844);
    for(const label of games){
        reject(label,q=>q.simulator[2][0]++);
        reject(label,q=>q.simulator[2][1][0]++);
        reject(label,q=>q.simulator[2][2][0][2]='different');
        reject(label,q=>{for(const a of [q.reference,q.simulator])a[2][2][0][1]++});
    }
});
test('The animation case requires real TileBase callbacks and every rendered frame',()=>{
    const m=verifyExample(read('cascade'));
    assert.equal(m.measurements,4320);
    reject('cascade',q=>q.entered.pop());
    reject('cascade',(q,p)=>p.usage.entered--);
    for(const offset of [0,4,8]){
        reject('cascade',q=>{
            const raw=Buffer.from(q.simulator,'base64');
            raw.writeFloatLE(50,12*701+offset);
            q.simulator=raw.toString('base64');
        });
    }
});
