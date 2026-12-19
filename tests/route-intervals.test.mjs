import {verifiedPhysics,verifiedRun} from '../tools/route-evidence.mjs';
import {boardAction,boardWindows,solverMessages,wellSummary,wellWindows,wellPass} from '../tools/route-intervals.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardSummary,physicsSummary,rallySummary,effectorSummary} from '../tools/route-intervals.mjs';
const prefix='I 00:23:27.096 [Simulator 7] [Bridge.js:187] [PolySpecs] ';
const turn=(first,ns)=>'Frame intervals | '+first+' '+ns.length+' '+ns.map(t=>t+':17000').join(' ');
test('A board move records a complete budget cost including fractional work',()=>{
    const action=cost=>'Level select, 85 cells, ray swipe, move spent, peak '+cost+' blocks PASS';
    for(const cost of ['174771.75','162143.5','171000','101.25'])assert.match(action(cost),boardAction);
    for(const cost of ['','1.','NaN','-1','-0.75','2.5.0','1x2','Infinity'])assert.doesNotMatch(action(cost),boardAction);
    assert.doesNotMatch(action('146').replace('85 cells','81 cells'),boardAction);
    assert.doesNotMatch(action('146')+' extra',boardAction);
});

test('Lightwell times the three solves, controls and replay through the completed run',()=>{
    const mark=(name,n)=>'Lightwell timing | '+name+' '+n;
    const one=Array(24).fill(32_000_000);
    const rows=['Game ready | 48 objects','Frame intervals | begin ns',mark('play',3),mark('solve',8),mark('first',15),mark('second',23),
        turn(1,one),mark('third',38),mark('replay',41),wellPass,turn(25,one.with(15,85_000_000).with(16,460_000_000)),
        mark('drained',65),'Lightwell timing complete PASS'].map(s=>prefix+s);
    const result=wellSummary(rows);
    verifiedRun(result,wellWindows);
    assert.deepEqual(Object.values(result.sections).map(x=>x.count),[38,5,7,8,15]);
    assert.equal(result.sections.play.frameMs.peak,85);
    assert.throws(()=>wellSummary(rows.filter(x=>!x.includes(wellPass))));
    assert.throws(()=>wellSummary(rows.filter(x=>!x.includes('second'))));
    assert.throws(()=>wellSummary(rows.map(x=>x.replace('replay 41','replay 39'))));
    assert.throws(()=>wellSummary(rows.map(x=>x.replace('15 poke','14 poke'))));
    const bad=structuredClone(result);
    bad.entries[12][0]++;
    assert.throws(()=>verifiedRun(bad,wellWindows));
});

function replay(){
    const normal=30_000_000,series=Array(24).fill(normal);
    const stamp=(label,n)=>'Board timing | '+label+' '+n;
    return ['Play ready | 51 objects','Frame intervals | begin ns',stamp('select',3),stamp('ready',7),
        stamp('press',25),turn(1,series.with(0,90_000_000).with(5,350_000_000)),
        stamp('swipe',26),'Board idle with 3 legal moves PASS','Hold 3 and refraction 6 effect frames PASS',
        stamp('settled',31),'Level select, 85 cells, ray swipe, move spent, peak 121.5 blocks PASS',
        turn(25,series.with(0,65_000_000).with(6,900_000_000)),stamp('drained',55),
        'Board timing complete PASS'].map(s=>prefix+s);
}
test('The two game windows account for every delivered interval through the outcome',()=>{
    const {entries,summary,sections}=boardSummary(replay());
    assert.deepEqual(verifiedRun(boardSummary(replay()),boardWindows),summary);
    assert.equal(entries.length,48);
    assert.deepEqual([summary.count,summary.slowest,summary.frameMs.peak],[30,6,350]);
    const {startup,transition,play,interaction,cascade}=sections;
    assert.equal(startup.count+play.count,summary.count);
    assert.equal(startup.elapsedNs+play.elapsedNs,summary.elapsedNs);
    assert.equal(transition.count,4);
    assert.equal(transition.frameMs.peak,350);
    assert.equal(play.count,24);
    assert.equal(play.frameMs.peak,65);
    assert.equal(interaction.frameMs.peak,65);
    assert.equal(cascade.frameMs.peak,30);
    assert.equal(cascade.count,5);
    assert.equal(summary.meetsRate,false);
    assert.equal(play.meetsRate,true);
    assert.equal(play.meetsP95,true);
});
test('Each mark, elapsed interval and game assertion must come from the same complete run',()=>{
    const ok=replay();
    for(let i=0;i<ok.length;i++){
        assert.throws(()=>boardSummary(ok.toSpliced(i,1)));
        assert.throws(()=>boardSummary(ok.toSpliced(i,0,ok[i])));
    }
    for(const [a,b] of [['85 cells','84 cells'],['3 legal','0 legal'],['refraction 6','refraction 0'],['ready 7','ready 3'],
        ['swipe 26','swipe 2'],['drained 55','drained 54'],['25 24','26 24']]){
        assert.throws(()=>boardSummary(ok.map(s=>s.replace(a,b))));
    }
    assert.throws(()=>boardSummary(ok.with(3,ok[3].replace('Simulator 7','Simulator 8'))),/Mixed/);
});

test('A scene change belongs to the incoming PhysicsExample, including a long load interval',()=>{
    const values=Array(144).fill(30_000_000);
    values[59]=340_000_000;
    const transcript=['Test ready | 14 objects','Frame intervals | begin ns'];
    for(let k=0;k<144;k+=24){
        if(k===48)transcript.push('Physics steps | a 84 0','Physics timing | a 60');
        transcript.push(turn(k+1,values.slice(k,k+24)));
        if(k===96)transcript.push('Physics steps | b 2 78','Physics timing | b 121','2 scenes | 120 frames | 0 controls | physics catalog PASS');
    }
    transcript.push('Physics timing | drained 145','Physics timing complete PASS');
    const run=transcript.map(x=>prefix+x);
    const {summary,sections,steps}=physicsSummary(run,['Drop','Tower']);
    const audit=()=>({...physicsSummary(run.map(x=>x.replace('b 2 78','b 80 0')),['Drop','Tower']),solver:['native Box2D available']});
    const verify=x=>verifiedPhysics(x,['Drop','Tower']);
    assert.equal(verify(audit()).native,164);
    assert.equal(verify(audit()).reports.Tower.meetsRate,false);
    for(const edit of [
        o=>o.solver.push('reverted'),
        o=>o.solver.pop(),
        o=>o.solver.push('native Box2D available'),
        o=>o.steps.Tower=steps.Tower,
        o=>o.entries[59][0]=30_000_000,
        o=>o.entries[32][1]=-1,
        o=>o.checkpoints.b++,
        o=>o.sections.Drop.count--,
        o=>o.sections.Tower.meetsRate=true,
        o=>o.summary.frameMs.p95=0
    ]){
        const sample=audit();edit(sample);
        assert.throws(()=>verify(sample));
    }
    assert.deepEqual(steps,{Drop:{native:84,script:0},Tower:{native:2,script:78}});
    assert.equal(summary.count,120);
    assert.equal(sections.Drop.count,59);
    assert.equal(sections.Drop.missed,0);
    assert.equal(sections.Tower.count,61);
    assert.equal(sections.Tower.slowest,60);
    assert.equal(sections.Tower.frameMs.peak,340);
    assert.equal(sections.Tower.meetsRate,false);
    assert.equal(summary.elapsedNs,sections.Drop.elapsedNs+sections.Tower.elapsedNs);
    assert.throws(()=>physicsSummary(run,['Drop','Drop']));
    for(const [a,b] of [['a 84','a -84'],['b 2 78','a 2 78'],['b 121','b 120'],['a 60','a 59'],['120 frames','121 frames'],['2 scenes','12 scenes']]){
        assert.throws(()=>physicsSummary(run.map(s=>s.replace(a,b)),['Drop','Tower']));
    }
});

test('The driving replay requires all three deliveries, overshoot, reverse, poke and the selected solver',()=>{
    const lines=['Rally ready | 56 objects','Frame intervals | begin ns',
        'Rally timing | drive 4','Rally timing | reverse 8',
        'Dusk Rally parked 1/3','Rally timing | first 16',
        'Dusk Rally parked 2/3','Rally timing | second 22',
        turn(1,Array(24).fill(32_000_000)),'Dusk Rally parked 3/3','Rally timing | third 30',
        'Rally solver | 79 0','Rally timing | reset 42',
        'Dusk Rally ray overshoot, reverse, 3 stops, poke reset PASS',turn(25,Array(24).fill(32_000_000)),
        'Rally timing | drained 66','Rally timing complete PASS'].map(p=>prefix+p);
    const native=rallySummary(lines,'native');
    assert.deepEqual(native.steps,{native:79,script:0});
    assert.equal(native.summary.count,41);
    assert.equal(native.sections.driving.count,26);
    assert.equal(native.sections.poke.count,12);
    assert.throws(()=>rallySummary(lines,'script'));
    for(const [a,b] of [['79 0','75 4'],['1/3','2/3'],['reverse 8','reverse 17'],['reset PASS','reset'],['66','65']])
        assert.throws(()=>rallySummary(lines.map(v=>v.replace(a,b)),'native'));
    assert.equal(rallySummary(lines.map(v=>v.replace('79 0','0 82')),'script').steps.script,82);
});

test('The accelerated solver must retain all 840 poses, including pre-solve velocity and torque checks',()=>{
    const names=Array.from({length:14},(_,i)=>'Body '+i);
    const reference={names,checks:10,rows:[]},prints=[prefix+'Effector bodies | '+JSON.stringify(names)];
    for(let step=1;step<=60;step++){
        if(step===40)prints.push(prefix+'Effector checks 10/10 PASS');
        const poses=names.map((_,i)=>[i,step,180,step,-i,1,2,3,4]);
        reference.rows.push({step,poses});
        for(let i=0;i<2;i++){
            const packet=poses.slice(i*7,i*7+7).map(row=>row.map((n,k)=>(k===2?n-360:n)*1e6));
            prints.push(prefix+'Effector points | '+step+' '+i+' '+JSON.stringify(packet));
        }
    }
    prints.push(prefix+'60 native effector steps, 840 poses PASS');
    const record=effectorSummary(prints,reference);
    assert.equal(record.nativeSteps,60);
    assert.equal(record.poses,840);
    assert(Object.values(record.maxError).every(n=>n===0));
    assert.throws(()=>effectorSummary(prints.slice(1),reference));
    for(const [source,changed] of [['Simulator 7','Simulator 6'],['1 0 [[','1 1 [['],['0,1000000','null,1000000'],
        ['-180000000','-181000000'],['1000000','1020000'],['4000000','4020000']]){
        const broken=prints.slice();
        broken[1]=broken[1].replace(source,changed);
        assert.throws(()=>effectorSummary(broken,reference));
    }
});

test('Solver telemetry keeps exactly one positive startup and rejects fallback messages',()=>{
    const ok=prefix+'Physics2D | native Box2D available';
    assert.deepEqual(solverMessages([ok]),['native Box2D available']);
    for(const lines of [[],[ok,ok],[ok,prefix+'Physics2D | script solver: native module unavailable']])
        assert.throws(()=>solverMessages(lines));
});

import {drivingResults,boardResult,fieldResult,catalogResults,wellResult,performanceTable,tableRuns} from '../tools/route-results.mjs';
import {verifyRemapping,verifyInputValues} from '../tools/remapping.mjs';
import {verifyComposition,verifyKeyLayout} from '../tools/composition.mjs';
import {verifyBadge} from '../tools/badge.mjs';

test('Both Dusk Rally solvers finish the route and poke reset under their own recorded clocks',()=>{
    for(const {comparison:c} of drivingResults()){
        assert(c.steps[c.backend]>0);
        assert(c.sections.driving.count>=60);
        assert.equal(c.summary.target,30);
    }
});

test('Lightwell includes controls, each solved puzzle and Replay in the live receipt',()=>{
    const {summary,sections,checkpoints}=wellResult().comparison;
    assert.equal(summary.target,30);
    assert.equal(sections.play.count,checkpoints.replay-checkpoints.play);
    assert.equal(sections.play.count,sections.controls.count+sections.first.count+
        sections.second.count+sections.third.count+checkpoints.replay-checkpoints.third);
    assert(sections.controls.count>0&&sections.first.count>0&&sections.second.count>0&&sections.third.count>0);
});

test('Board timing includes scene load, input and the first complete cascade',()=>{
    const {summary,sections}=boardResult().comparison;
    assert.equal(summary.target,30);
    assert.equal(summary.count,sections.startup.count+sections.play.count);
    assert(sections.interaction.count>sections.cascade.count);
});

test('All 840 native effector poses use the Unity reference for the current editor',()=>{
    const c=fieldResult().comparison;
    assert.equal(c.poses,c.bodies*c.nativeSteps);
    assert.equal(c.scriptSteps,0);
});

test('Every 60-update PhysicsExamples2D scene is timed with the native module throughout',()=>{
    const {runs,steps,timing}=catalogResults();
    assert.equal(runs.length,12);
    assert(steps>0);
    assert.equal(Object.keys(timing.rates).length,94);
});

test('Each performance table row reports the actual frame and bridge windows',()=>{
    const rows=performanceTable().split('\n').slice(2);
    const captures=[...drivingResults(),boardResult(),wellResult(),...tableRuns().map(r=>r.report),
        verifyRemapping(),verifyInputValues(),verifyComposition(),verifyKeyLayout(),verifyBadge()];
    assert.equal(rows.length,captures.length);
    for(const r of captures){
        const matches=rows.filter(line=>line.includes('/'+r.label+'.json'));
        assert.equal(matches.length,1);
        const cells=matches[0].split('|').map(k=>k.trim());
        const {driving,play,browse}=r.comparison.sections??r.comparison,w=driving??play??browse;
        assert.equal(cells[3],w.fps.toFixed(2)==='30.00'&&w.fps!==30?
            (w.meetsRate?'just over 30 fps':'just under 30 fps'):w.fps.toFixed(2)+' fps');
        assert.equal(cells[4],w.frameMs.p95.toFixed(2)+' ms');
        assert.equal(cells[5],w.tickMs.p95.toFixed(2)+' ms');
        assert.equal(['Average only','Both met'].includes(cells[6]),w.meetsRate);
        assert.equal(['p95 only','Both met'].includes(cells[6]),w.meetsP95);
    }
});

test('Release reporting uses the active game windows and the intersection of both frame goals',async()=>{
    const {routeNote,drivingResults,boardResult,catalogResults}=await import('../tools/route-results.mjs');
    const note=routeNote(),{rates}=catalogResults(),scenes=Object.values(rates);
    const windows=[...drivingResults().map(r=>r.comparison.sections.driving),boardResult().comparison.sections.play,
        wellResult().comparison.sections.play];
    for(const s of windows){
        const n=(s.count*1e9/s.elapsedNs).toFixed(2);
        if(n==='30.00')assert.match(note,/30(?:\.00)? fps/);
        else assert.ok(note.includes(n+' fps'),n);
    }
    const onTime=scenes.filter(r=>r.meetsRate);
    assert.ok(note.includes('Of '+scenes.length+' short physics scenes, '+onTime.length+' averaged at least 30 fps.'));
    const both=onTime.filter(r=>r.meetsP95).length;
    assert.ok(note.includes((both?both+' also':'None of them')+' kept at least 95% of frame intervals within 33.3 ms.'));
});
