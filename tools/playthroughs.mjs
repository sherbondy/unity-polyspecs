// Play upstream games through the same stage rays as an interactive Lens.
// Terminal outcomes, checkpoint motion and delivery cadence are independent.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const read=file=>readFileSync(file,'utf8');
const fixture=file=>JSON.parse(read('Validation/'+file));
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const lock='playthrough.lock.json',inputs='Fixtures/playthrough.json';
const pins=fixture(lock),plans=fixture(inputs);
const modes=['Classic','Hockey','Foosball'];
export const playthroughs=[...plans.games.map(g=>g.label),'matchroom','matchclock'];
const isMatch=id=>id==='matchroom'||id==='matchclock';
const plan=id=>plans.games.find(g=>g.label===id);
const baseline=id=>'Fixtures/playthroughs/'+id+'.json';
const trace=id=>'Interop/'+(isMatch(id)?'Match':'Route')+'Trace.js';
const sources=id=>Object.fromEntries([lock,trace(id),baseline(id),...isMatch(id)?
    ['Runtime/MatchCapture.cs']:[inputs,'PlayMode/RouteChecks.cs','PlayMode/PolySpecs.RouteTests.asmdef']
].map(file=>[file,hash('Validation/'+file)]));
const end=id=>isMatch(id)?'Match | three modes complete':'Route | '+id+' controls complete';
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const round=x=>Number(x.toFixed(6));
const distance=(a,b,i=0)=>Math.hypot(a[i]-b[i],a[i+1]-b[i+1]);
const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;

export function motion(id,rows,ref=fixture(baseline(id)).rows){
    const game=plan(id);
    assert.equal(rows.length,game.steps.length);
    assert.equal(rows.length,ref.length);
    let last=0;
    return rows.map((r,i)=>{
        const expected=ref[i];
        const {poses,...fields}=r,{poses:unity,...target}=expected;
        assert.deepEqual(fields,target,id+' at step '+i);
        assert.equal(i,r.step);
        const step=game.steps[i];
        assert(integer(r.frame,last+1)&&r.frame<=last+step.frames);
        if(r.frame<last+step.frames)assert(step.until>0&&r.score>=step.until);
        last=r.frame;
        assert(vector(poses,game.watch.length*4)&&vector(unity,poses.length));
        let position=0,angle=0;
        const missed=[];
        for(const [j,name] of game.watch.entries()){
            const offset=j*4,active=poses[offset];
            assert.equal(active,unity[offset]);
            assert(active===0||active===1);
            if(!active){
                assert.deepEqual(poses.slice(offset,offset+4),[0,0,0,0]);
                continue;
            }
            const error=distance(poses,unity,offset+1);
            const degrees=Math.abs(((poses[offset+3]-unity[offset+3]+180)%360+360)%360-180);
            if(error>.04||degrees>.25)missed.push(name);
            position=Math.max(position,error);
            angle=Math.max(angle,degrees);
        }
        return {frame:r.frame,position:round(position),angle:round(angle),missed};
    });
}

function matchRun(rows,lens){
    let i=0,frame=0;
    const next=stage=>{
        const row=rows[i++];
        assert.equal(row.stage,stage);
        assert(integer(row.frame,frame+1));
        frame=row.frame;
        return row;
    };
    const results=modes.map(mode=>{
        const begin=i;
        const start=next('start'),move=next('move'),pause=next('pause'),hold=next('hold'),resume=next('resume');
        assert.deepEqual(start.points,[0,0]);
        assert(move.paddles[0]>start.paddles[0]+.01&&move.paddles[1]<start.paddles[1]-.01);
        assert.equal(hold.frame-pause.frame,16);
        for(const k of ['time','fixedTime','paddles','ball','points'])assert.deepEqual(hold[k],pause[k]);
        const goals=[];
        let score=[0,0];
        do{
            const goal=next('goal');
            const diff=goal.points.map((p,j)=>p-score[j]);
            assert(diff.length===2&&diff.includes(0)&&diff.includes(1));
            score=goal.points;
            goals.push(goal);
            assert.equal(goal.won,Math.max(...score)===5);
        }while(mode==='Classic'&&!goals.at(-1).won);
        if(mode==='Classic'){
            const restart=next('restart');
            assert(!restart.won);
            assert.deepEqual(restart.points,[0,0]);
        }
        const game=rows.slice(begin,i);
        for(const row of game){
            assert.equal(row.scene,'PaddleBall'+mode+'_Scene');
            for(const k of ['points','paddles','ball'])assert(vector(row[k],2));
            assert(row.points.every(p=>integer(p)&&p<=5));
            assert.deepEqual(row.points.map(String),row.text);
            if(lens)assert.deepEqual(row.glyphs,row.text.map(s=>4*s.length));
            assert.equal(row.paused,['pause','hold'].includes(row.stage));
            assert(Number.isFinite(row.time)&&Number.isFinite(row.fixedTime));
            assert(row.time>=row.fixedTime&&row.time-row.fixedTime<.021);
            if(row.stage!=='goal'){assert(!row.won);assert.deepEqual(row.points,[0,0])}
        }
        assert.equal(next('menu').scene,'Bootloader_Scene');
        return {mode,game,goals,resume};
    });
    assert.equal(i,rows.length);
    return results;
}

function matches(id,rows){
    const original=matchRun(fixture(baseline(id)).rows,false);
    return matchRun(rows,true).map(({mode,game,goals,resume},i)=>{
        const other=original[i];
        const timings=({goals,resume})=>goals.map((g,k)=>g.frame-(goals[k-1]||resume).frame);
        const scores=values=>values.map(x=>x.points);
        const common=Math.min(game.length,other.game.length);
        let maxBall=0,maxPaddle=0;
        const missed=[];
        for(let j=0;j<common;j++){
            const a=game[j],b=other.game[j];
            if(a.stage!==b.stage){missed.push(j);continue}
            const ball=distance(a.ball,b.ball);
            const paddle=Math.max(...a.paddles.map((p,k)=>Math.abs(p-b.paddles[k])));
            if(ball>.04||paddle>.04)missed.push(j);
            maxBall=Math.max(maxBall,ball);
            maxPaddle=Math.max(maxPaddle,paddle);
        }
        for(let j=common;j<Math.max(game.length,other.game.length);j++)missed.push(j);
        return {mode,unity:scores(other.goals),simulator:scores(goals),
            unityFrames:timings(other),simulatorFrames:timings({goals,resume}),
            maxBall:round(maxBall),maxPaddle:round(maxPaddle),missed};
    });
}


// Keep game time and goal intervals comparable while actual loading
// duration stays in the wall-clock samples. The input cannot read a
// reference clock, pose or score from the native runs.
function verifyLoadClock(id,rows){
    const {rows:first,repeats,unpaused}=fixture(baseline(id));
    assert.equal(repeats.length,2);
    const trials=[first,...repeats];
    const runs=trials.map(r=>matchRun(r,false));
    const lens=matchRun(rows,true);
    const startFrames=r=>r.map(({game})=>game[0].frame);
    const peak=(values,value)=>Math.max(values,Math.abs(value));
    let maxMotion=0,maxTime=0,checkpoints=0,goals=0;
    for(const native of runs){
        for(const [m,actual] of lens.entries()){
            const expected=native[m];
            assert.equal(actual.game.length,expected.game.length);
            const origin=actual.game[0].frame,base=expected.game[0].frame;
            for(const [i,row] of actual.game.entries()){
                const other=expected.game[i];
                for(const k of ['stage','scene','won','paused','points','text'])assert.deepEqual(row[k],other[k],actual.mode+' '+i+' '+k);
                assert.equal(row.frame-origin,other.frame-base,actual.mode+' offset at '+row.stage);
                for(const k of ['time','fixedTime'])maxTime=peak(maxTime,row[k]-other[k]);
                for(const k of ['ball','paddles'])for(let j=0;j<2;j++)maxMotion=peak(maxMotion,row[k][j]-other[k][j]);
            }
        }
    }
    for(const {game,goals:g} of lens){checkpoints+=game.length;goals+=g.length}
    assert(maxMotion<=.001,'Over 1 mm with loading paused');
    assert(maxTime<=.00001,'Divergent scaled clocks with loading paused');
    const raw=matchRun(unpaused,false);
    return {checkpoints,goals,players:runs.length,maxMotion,maxTime,
        unityStarts:runs.map(startFrames),simulatorStarts:startFrames(lens),
        unpausedScores:raw.map(m=>m.goals.map(r=>r.points))};
}

export function compareRun(id,rows,intervals){
    assert(playthroughs.includes(id));
    const comparison=isMatch(id)?{modes:matches(id,rows)}:{steps:motion(id,rows)};
    if(id==='matchclock')comparison.clock=verifyLoadClock(id,rows);
    // Elapsed real time between successive beforeTick calls, excluding
    // the first five startup ticks. Keep stalls during level changes.
    assert.equal(intervals.length,rows.at(-1).frame-5);
    return {...comparison,...cadence(intervals)};
}

export function cadence(intervals){
    assert(intervals.length>=60&&intervals.every(n=>integer(n,1)));
    const sorted=intervals.slice().sort((a,b)=>a-b);
    const total=intervals.reduce((a,b)=>a+b,0);
    const p95=sorted[Math.ceil(.95*sorted.length)-1];
    const order=createHash('sha256').update(JSON.stringify(intervals)).digest('hex');
    return {order,fps:round(1e6*intervals.length/total),p95Microseconds:p95,
        peakMicroseconds:sorted.at(-1),late:intervals.filter(v=>v*30>1e6).length};
}

export function verifyRun(proof){
    const {label:id,comparison:q}=proof;
    assert(playthroughs.includes(id));
    requireComparison(proof,id,id);
    assert.equal(proof.unity,pins.unity);
    assert.equal(proof.checkpoints.filter(s=>s===end(id)).length,1);
    assert.deepEqual(q.sources,sources(id));
    assert.equal(q.file,fixture(baseline(id)).file);
    const project=pins[isMatch(id)?'Paddle':'Playroom'];
    assert.match(project.files[q.file],/^[a-f0-9]{64}$/);
    assert.equal(q.commit,project.commit);
    assert.deepEqual(q.result,compareRun(id,q.rows,q.microseconds));
    assert.equal(proof.methods,proof.usage.emittedMethods);
    for(const [n,m] of [['entered','emittedMethods'],['reached','slots']]){
        assert(integer(proof.usage[n],1)&&proof.usage[n]<=proof.usage[m]);
    }
    return q.result;
}

export function playthroughNote(){
    const all=playthroughs.map(id=>{
        const proof=fixture('simulator/'+id+'.json');
        assert.equal(proof.label,id);
        return verifyRun(proof);
    });
    const games=all.filter(q=>q.steps),steps=games.flatMap(q=>q.steps);
    const within=rows=>rows.filter(row=>!row.missed.length).length;
    const complete=games.filter(q=>within(q.steps)===q.steps.length).length;
    const {modes}=all.find(q=>q.modes&&!q.clock);
    const controlled=all.find(q=>q.clock),{clock}=controlled;
    const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
    const results=modes.filter(m=>same(m.unity.flat(),m.simulator.flat()));
    const timing=results.filter(m=>same(m.unityFrames,m.simulatorFrames));
    const fps=all.map(q=>q.fps);
    return 'Against **Editor Play Mode** in separate [Unity Playground runs](Games.md#compare-the-runs), all '+games.length+
        ' games matched the recorded outcomes. Motion stayed within limits at '+within(steps)+' of '+steps.length+
        ' checkpoints and throughout '+complete+' games. In [PaddleGameSO](Games.md#try-paddlegameso), '+
        results.length+' of '+modes.length+' modes matched the recorded scores. '+
        (timing.length?timing.length+' matched both scores and goal timing. ':
            'No mode matched both scores and goal timing. ')+'With the clock paused during loading, '+
        clock.goals+' goals and '+clock.checkpoints+' gameplay checkpoints matched '+clock.players+' Unity player runs. '+
        'That [controlled run](../Validation/simulator/matchclock.json) averaged **'+controlled.fps.toFixed(2)+
        ' fps**, '+(controlled.fps>=30?'meeting':'below')+' the 30 fps target. The 95th percentile frame took '+
        (controlled.p95Microseconds/1000).toFixed(2)+' ms. The '+all.length+' signed runs averaged '+
        Math.min(...fps).toFixed(2)+' to '+Math.max(...fps).toFixed(2)+' fps in the Simulator.';
}

export function captureRun(lines,proof,folder){
    const id=proof.label;
    assert(playthroughs.includes(id));
    const prefix=isMatch(id)?'Match':'Route';
    const data=prefix+' data ',pace=prefix+' intervals ';
    const rows=[],microseconds=[];
    assert.equal(lines.filter(text=>text===end(id)).length,1);
    for(const line of lines){
        if(line.startsWith(data))rows.push(JSON.parse(line.slice(data.length)));
        if(line.startsWith(pace)){
            const chunk=line.slice(pace.length),split=chunk.indexOf(' ');
            assert.equal(chunk.slice(0,split),String(microseconds.length));
            const values=JSON.parse(chunk.slice(split+1));
            assert(Array.isArray(values)&&values.length>0&&values.length<=75);
            microseconds.push(...values);
        }
    }
    const project=pins[isMatch(id)?'Paddle':'Playroom'];
    const root=join(folder,'../../../..');
    for(const [name,sha] of Object.entries(project.files))assert.equal(hash(join(root,name)),sha,name);
    const script=read(join(folder,'Assets/Bridge.js'));
    assert(script.includes(read('Validation/'+trace(id)).trim()),'Observer differs');
    if(isMatch(id))assert.equal(script.includes('const polyHoldLoadClock=true;'),id==='matchclock','Loading clock mode differs');
    const {file,clock}=fixture(baseline(id));
    if(!isMatch(id)){
        const input={...plan(id),rate:plans.rate,seed:plans.seed,clock};
        assert(script.includes('const polyRoute='+JSON.stringify(input)+';'),'Input sequence differs');
    }
    assert(!script.includes('PolySpecs.Measurements.MatchCapture'),'Player observer inside Lens');
    proof.checkpoints.push(end(id));
    proof.comparison={commit:project.commit,file,sources:sources(id),rows,microseconds,result:compareRun(id,rows,microseconds)};
    verifyRun(proof);
}
