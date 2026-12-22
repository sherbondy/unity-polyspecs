import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {playthroughs,compareRun,verifyRun,playthroughNote} from '../tools/playthroughs.mjs';

function receipt(id){
    return JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
}
const clone=x=>structuredClone(x);
const replay=(id,q)=>compareRun(id,q.rows,q.microseconds);

test('Each signed hand replay checks outcomes and reports motion separately from elapsed time',()=>{
    assert.deepEqual([...playthroughs].sort(),['barrage','descent','labyrinth','matchclock','matchroom','merchant','pitch','stars']);
    let count=0;
    const digests=new Set();
    for(const id of playthroughs){
        const proof=receipt(id),q=proof.comparison;
        assert.equal(proof.label,id);
        const check=verifyRun(proof);
        assert(!digests.has(proof.packageSha256));
        digests.add(proof.packageSha256);
        assert.equal(q.microseconds.length,q.rows.at(-1).frame-5);
        const actual=q.microseconds.reduce((a,b)=>a+b,0);
        assert.equal(check.fps,Number((q.microseconds.length*1e6/actual).toFixed(6)));
        assert.equal(check.p95Microseconds,q.microseconds.toSorted((a,b)=>a-b)[Math.ceil(.95*q.microseconds.length)-1]);
        assert.equal(check.peakMicroseconds,Math.max(...q.microseconds));
        if(id==='matchroom'||id==='matchclock')assert.deepEqual(check.modes.map(m=>m.mode),['Classic','Hockey','Foosball']);
        else count+=check.steps.length;
    }
    assert.equal(count,73);
    const controlled=receipt('matchclock').comparison.result,note=playthroughNote();
    assert.ok(note.includes('**'+controlled.fps.toFixed(2)+' fps**, '+
        (controlled.fps>=30?'meeting':'below')+' the 30 fps target'));
    assert.ok(note.includes((controlled.p95Microseconds/1000).toFixed(2)+' ms'));
});

test('Reject missing events, mismatched source hashes, reordered intervals and claims of unobserved coverage',()=>{
    const proof=receipt('labyrinth');
    for(const change of [
        p=>p.comparison.rows.pop(),
        p=>p.comparison.rows.reverse(),
        p=>p.comparison.result.steps.pop(),
        p=>p.comparison.rows[0].frame++,
        p=>p.comparison.microseconds.reverse(),
        p=>p.comparison.microseconds.push(1),
        p=>p.comparison.microseconds[2]=0,
        p=>p.comparison.sources['Interop/RouteTrace.js']='a'.repeat(64),
        p=>p.usage.entered=0,
        p=>p.usage.reached=p.usage.slots+1,
        p=>p.checkpoints.push('Route | labyrinth controls complete')
    ]){
        const copy=clone(proof);change(copy);
        assert.throws(()=>verifyRun(copy),change.toString());
    }
});

test('Winning cannot hide the difference between a new pose and a matching pose',()=>{
    const proof=receipt('pitch'),q=proof.comparison;
    const i=q.rows.findIndex(r=>r.poses[0]);
    assert(i>=0);
    const {poses}=q.rows[i];
    poses[3]+=360;
    assert.deepEqual(replay('pitch',q).steps[i],q.result.steps[i]);
    poses[1]+=5;
    const drift=replay('pitch',q).steps[i];
    assert(drift.position>4&&drift.missed.length);
    assert.throws(()=>verifyRun(proof));
    poses[1]=Infinity;
    assert.throws(()=>replay('pitch',q));
});

test('Scoring, pause stability, movement, rendered digits, restart and return to menu are independent gates',()=>{
    const room=receipt('matchroom').comparison;
    for(const [stage,change] of [
        ['move',r=>r.paddles=[-1e6,1e6]],
        ['hold',r=>r.time+=1],
        ['hold',r=>r.ball[0]+=.01],
        ['goal',r=>r.text=['4','9']],
        ['goal',r=>r.glyphs[0]=0],
        ['goal',r=>r.points=[2,0]],
        ['restart',r=>r.won=true],
        ['menu',r=>r.scene='PaddleBallClassic_Scene']
    ]){
        const q=clone(room);
        change(q.rows.find(r=>r.stage===stage));
        assert.throws(()=>replay('matchroom',q),stage);
    }
    const cut=clone(room);
    cut.rows.splice(cut.rows.findIndex(r=>r.stage==='menu')+1);
    cut.microseconds.length=cut.rows.at(-1).frame-5;
    assert.throws(()=>replay('matchroom',cut));
});

test('The paused loading run matches every player capture, including ticks after restart and score text',()=>{
    const proof=receipt('matchclock');
    const {clock,modes}=verifyRun(proof);
    assert.equal(clock.players,3);
    assert.equal(clock.checkpoints,26);
    assert.equal(clock.goals,10);
    assert.ok(clock.maxMotion<=.001&&clock.maxTime<=.00001);
    for(const mode of modes){
        assert.deepEqual(mode.simulator,mode.unity);
        assert.deepEqual(mode.simulatorFrames,mode.unityFrames);
        assert.deepEqual(mode.missed,[]);
    }
    for(const change of [
        r=>r.time+=.0001,
        r=>r.fixedTime-=.0001,
        r=>r.ball[0]+=.002,
        r=>r.paddles[0]+=.002,
        r=>r.frame++,
        r=>{r.points.reverse();r.text.reverse()}
    ]){
        const q=clone(proof.comparison);
        change(q.rows.find(r=>r.stage==='goal'));
        assert.throws(()=>replay('matchclock',q),change.toString());
    }
    const shorter=clone(proof);
    shorter.comparison.result.clock.players=1;
    assert.throws(()=>verifyRun(shorter));
    const swapped=clone(proof);
    swapped.comparison.sources['Fixtures/playthroughs/matchclock.json']=receipt('matchroom').comparison.sources['Fixtures/playthroughs/matchroom.json'];
    assert.throws(()=>verifyRun(swapped));
});
