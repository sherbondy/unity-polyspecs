import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=file=>JSON.parse(readFileSync(new URL('../Validation/'+file+'.json',import.meta.url)));
const board=read('board'),preview=read('simulator/gem-swipe'),launch=read('simulator/gem-scenes');
const pair=read('sample-pairs').find(p=>p.key==='gem');

test('The private board keeps the menu idle through six startup stalls on the signed launch build',()=>{
    assert.equal(board.sha256,launch.packageSha256);
    assert.equal(pair.launch,launch.scriptSha256);
    assert.equal(board.signatureVerified,true);
    assert.equal(board.methods,launch.methods);
    assert.equal(board.audio,true);
    assert.equal(board.soundtrack.clips,11);
    assert.equal(board.soundtrack.stereo,9);
    assert.equal(board.soundtrack.pcm+board.soundtrack.vorbis,11);
    assert(board.soundtrack.vorbis>0&&board.soundtrack.bytes>0);
    for(const {playback} of [...board.rows,...board.objective]){
        assert(playback.plays>=playback.distinct&&playback.distinct>0);
    }
    const schedules=[[17,2100],[17,0,2100],[17,17,2100],[17,1,0,2100],[3000,200,200,2100],[17,17,17,2100]];
    assert.deepEqual(board.startup,schedules.map(stepsMs=>({stepsMs,entries:3,unselected:true,cover:0,exceptions:0})));
});

test('Each of five clocks plays and restarts all three boards plus the objective run',()=>{
    assert.deepEqual(board.rates,[60,30,15,90,120]);
    assert.equal(board.rows.length,15);
    assert.equal(board.objective.length,5);
    for(const hz of board.rates){
        const rows=board.rows.filter(r=>r.hz===hz);
        const objective=board.objective.filter(r=>r.hz===hz);
        assert.deepEqual(rows.map(row=>row.level),[1,2,3]);
        assert.deepEqual(objective.map(row=>row.level),[2]);
        for(const row of [...rows,...objective]){
            assert.equal(row.cells,[0,85,60,96][row.level]);
            assert.equal(row.replay,true);
            assert(Number.isSafeInteger(row.consumed)&&row.consumed>0&&row.gestures>=row.consumed);
            assert.equal(row.consumed+row.remaining,20);
            assert(row.checkedRects>=3&&row.maxLayoutError>=0&&row.maxLayoutError<=.5);
            assert(row.goalsLeft>=0);
            if(row.result==='won')assert.equal(row.goalsLeft,0);
            else{
                assert.equal(row.result,'out of moves');
                assert(row.goalsLeft>0);
                assert.equal(row.remaining,0);
            }
        }
    }
});

test('The same signed swipe companion emits both visible batches on every portable and NDK replay',()=>{
    const effects=read('gem-effects');
    assert.equal(preview.signatureVerified,true);
    assert.equal(preview.errors,0);
    assert.equal(preview.scriptSha256,pair.replay);
    assert.notEqual(preview.packageSha256,board.sha256);
    assert.equal(effects.packageSha256,preview.packageSha256);
    assert.equal(effects.scriptSha256,preview.scriptSha256);
    assert.equal(effects.unity,preview.unity);
    assert.equal(effects.successfulSwipes,effects.runs.length);
    assert(effects.cycles>=6&&effects.runs.length===effects.cycles*2);
    for(const backend of ['portable','NDK']){
        const rows=effects.runs.filter(r=>r.backend===backend);
        assert.deepEqual(rows.map(row=>row.cycle),Array.from({length:effects.cycles},(_,i)=>i+1));
        for(const {progress,holdFrames,refractionFrames,legalMoves} of rows){
            assert([holdFrames,refractionFrames,legalMoves].every(n=>Number.isSafeInteger(n)&&n>0));
            assert.deepEqual(progress[0],[0,0,0]);
            assert.equal(progress.at(-1)[0],7);
            for(let i=1;i<progress.length;i++){
                const [step,frame,ms]=progress[i], [previous,count,time]=progress[i-1];
                assert([step,frame,ms].every(Number.isSafeInteger));
                assert(step===previous||step===previous+1);
                assert(frame>count&&ms>=time&&ms<=36000);
            }
        }
    }
});

test('The current Gem Hunter Match build keeps every supplied script, scene and prefab in the 6.7 import',()=>{
    assert.equal(launch.unity,board.unity);
    assert.equal(launch.packageBytes,board.packageBytes);
    const r=read('sample-imports67').samples.find(r=>r.name==='Gem Hunter Match');
    assert.equal(r.packageSha256,read('sample-imports').samples.find(s=>s.name===r.name).packageSha256);
    assert.deepEqual([r.files,r.exact,r.changed,r.scripts,r.scenes,r.prefabs],[453,446,7,34,6,46]);
    assert.deepEqual(r.changedByType,{'.asset':4,'.mat':3});
    assert.deepEqual([r.missing,r.guidMismatches],[0,0]);
    for(const [suffix,key] of [['.cs','scripts'],['.unity','scenes'],['.prefab','prefabs']])
        assert.equal(r.exactByType[suffix],r[key]);
});
