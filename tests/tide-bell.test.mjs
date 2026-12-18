import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';
import {editorOf} from '../tools/unity-version.mjs';

function drive(dt=1/60){
    const api=play('tide-bell'),{state:s,doc,script,tick}=api;
    const game=script('TideBell'),course=script('BellCourse');
    const at=c=>s.world(c.$node).p;
    const step=(n=1)=>tick(n,dt);
    step(6);
    const send=(slot,target,held)=>{
        const point=at(target);
        if(!slot){
            const screen=s.call('Camera','WorldToViewportPoint',s.component(s.map[doc.camera],'Camera'),[point]);
            s.pointer(screen.x,screen.y,held);
        }else{
            const x=slot===1?-.08:.08;
            s.spatial.update(hand(slot,x,.01,.13,held,{ray:[x,.01,.13,point.x-x,point.y-.01,point.z-.13]}));
        }
        step();
    };
    const cancel=slot=>{s.spatial.update({slot,cancel:true});step(2)};
    const aim=(slot,actor)=>{
        send(slot,actor,false);
        send(slot,actor,true);
        assert(game.held&&game.pressed);
    };
    const near=(a,b,limit=.003)=>{
        const p=at(a),q=at(b);
        assert(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<limit);
    };
    return {game,course,step,aim,cancel,near,send,at,...api};
}

test('both Tide Bell scenes fit and practice uses exactly the exported game and generated notes',()=>{
    const path='Examples/tide-bell/';
    const file=f=>readFileSync(path+f);
    const sha=f=>createHash('sha256').update(file(f)).digest('hex');
    const runs=JSON.parse(readFileSync('Validation/tide-session.json'));
    const [practice,tracked]=runs;
    assert.deepEqual(runs.map(x=>x.kind),['practice','tracked']);
    for(const r of runs){
        assert.equal(r.unity,editorOf());
        assert(r.signatureVerified&&r.packageBytes>0&&r.packageBytes<=25_000_000);
        assert.equal(r.packageId,'dev.polyspecs.samples.tidebell.'+r.kind);
        assert.equal(r.rounds,1);assert.equal(r.notes,3);assert(r.restarted);
        assert(!r.diagnostics.includes('PS476'));
    }
    assert(tracked.diagnostics.includes('PS475')&&!practice.diagnostics.includes('PS475'));
    assert(tracked.pendingHidden&&tracked.edgeRejected&&tracked.shortHoldCanceled&&tracked.trackingLoss&&tracked.newSession&&tracked.relocated);
    assert.equal(practice.sceneSha256,sha('scene.json'));
    assert.equal(practice.methodsSha256,sha('methods.js'));
    const {voices}=JSON.parse(file('scene.json'));
    assert.equal(voices.clips.length,3);
    assert.deepEqual(practice.chimes,voices.clips.map(({track},i)=>({track,sha256:sha('bell-'+(i+1)+'.wav')})));
});

test('Tide Bell captures a hand until loss, then accepts the other and releases without a stuck press',()=>{
    const {game,course:c,state:s,send,aim,cancel,near}=drive();
    aim(1,c.bells[0]);near(c.cursor,c.bells[0]);
    send(2,c.bells[1],true);near(c.cursor,c.bells[0]);
    send(1,c.bells[2],true);near(c.cursor,c.bells[2]);
    cancel(1);
    assert(game.held&&!game.pressed);near(c.cursor,c.bells[1]);
    cancel(2);
    assert(!game.held&&!game.pressed);
    assert.equal(c.lit,0);
    assert.equal(s.exceptionCount,0);
});

test('mouse, left and right hand follow the same course at multiple simulation rates',()=>{
    for(const rate of [30,60,90,120]){
        const {game,course:c,doc,state:s,step,send,aim,cancel,near,audio}=drive(1/rate);
        assert(game.mounted&&game.practice);
        assert.equal(c.lit,0);
        for(let i=0;i<3;i++){
            const target=c.bells[i];
            aim(i,target);near(c.cursor,target);
            // The last pinch remains down after winning. It may not
            // accidentally start a new round.
            if(i<2)send(i,target,false);
            step(2*rate);
            assert.equal(c.lit,i+1);near(c.boat,target,.03);
            if(i===1)cancel(i);
        }
        assert(game.held);
        assert.equal(c.rounds,1);
        assert.equal(game.heading.$node.label.text,'HARBOR  LIT');
        assert(!s.active(c.cursor.$node)&&!s.active(c.beacon.$node));
        assert.deepEqual(audio.filter(row=>row[2]).map(row=>row[1]),doc.voices.clips.map(v=>v.track));
        cancel(2);
        aim(1,c);
        send(1,c,false);
        assert.equal(c.lit,0);
        assert.equal(c.rounds,1);
        assert(c.rings.every(r=>!s.active(r.$node))&&s.active(c.beacon.$node));
        assert.equal(s.exceptionCount,0);
    }
});

test('a direct visit to the last bell does not complete the course out of order',()=>{
    const {course:c,step,aim,cancel,near,audio}=drive();
    aim(2,c.bells[2]);cancel(2);
    step(95);near(c.boat,c.bells[2]);
    assert.equal(c.lit,0);
    assert.equal(c.rounds,0);
    assert.equal(audio.length,0);
});
