import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {flight,flightNote} from '../tools/flight.mjs';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {polyScene} from '../tools/runtime.mjs';
import {readFrameLog,frameSummary,compareFrameRuns} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

function exercise(spacings,work=5000000,dt=1/60,host={measure:true,intervals:true}){
    const logs=[],reports=[];
    // One clock read at startup, two per tick. Game time stays independent.
    let now=0,i=0;
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],host,nodes:[]},[],{
        nanos:()=>i++%2===1?now-work:now,
        log:line=>logs.push(line),report:r=>reports.push(r)
    });
    now=work+1;
    s.tick(dt);
    for(const spacing of spacings){now+=spacing;s.tick(dt)}
    return {reports,logs,state:s,advance(ms){now+=ms*1e6;s.tick(dt)}};
}
test('flushing the end of a replay includes a partial block exactly once and keeps later serial numbers',()=>{
    const {state,logs,advance}=exercise([10000000,12000000,87000000,52000000]);
    assert.equal(logs.filter(s=>s.includes('Frame intervals |')).length,1);
    assert.equal(state.host.flushIntervals(),4);
    assert.equal(state.host.flushIntervals(),4);
    assert.deepEqual(readFrameLog(logs).entries.map(x=>x[0]),[10000000,12000000,87000000,52000000]);
    advance(18);advance(13);
    assert.equal(state.host.flushIntervals(),6);
    assert.deepEqual(readFrameLog(logs).entries.slice(4),[[18000000,5000000],[13000000,5000000]]);
    const n=exercise([10000000],2000000,1/60,{measure:true});
    assert.equal(n.state.host.flushIntervals(),1);
    assert.equal(n.logs.length,0);
});
test('wall clock drives the frame meter while a 60 Hz replay actually completes 20 updates per second',()=>{
    const {logs,reports}=exercise(Array(100).fill(50000000));
    assert.equal(reports.length,5);
    assert.equal(reports[0].fps,20);
    assert.equal(reports[0].p95,50);
    assert.equal(reports[0].ms,5);
    const r=frameSummary(readFrameLog(logs),{skip:20,count:60});
    assert.deepEqual([r.elapsedNs,r.fps,r.missed,r.meetsRate,r.meetsP95],[3000000000,20,60,false,false]);
    assert.equal(r.tickMs.mean,5);
    assert.equal(r.slowest,21);
});
test('30 fps requires the full window, preserves load stalls and exposes a missed p95 budget even when average fps is high',()=>{
    const ms=Array(100).fill(13);
    for(let i=0;i<6;i++)ms[30+i]=108;
    const {logs,reports}=exercise(ms.map(t=>t*1e6),2000000,1/12,{intervals:true});
    assert.equal(reports.length,0);
    const run=readFrameLog(logs),r=frameSummary(run,{skip:10,count:80});
    assert.ok(r.meetsRate&&!r.meetsP95);
    assert.equal(r.frameMs.p50,13);assert.equal(r.frameMs.p95,108);
    assert.equal(r.frameMs.peak,108);assert.equal(r.slowest,31);assert.equal(r.missed,6);
    assert.throws(()=>frameSummary(run,{count:101}),/Incomplete/);
    assert.throws(()=>frameSummary(run,{target:0}),/target/);
    assert.equal(frameSummary({entries:Array(100).fill([32000000,0]).map((p,i)=>i<5?[45000000,0]:p)}).meetsP95,true);
    const slow=exercise([2100000000,1010000000]);
    assert.equal(frameSummary(readFrameLog(slow.logs)).frameMs.peak,2100);
    assert.equal(slow.reports[0].fps,1e9/2100000000);
});
test('separate Simulator and Preview channels, reject truncation, clock changes, restarts and mixed recordings',()=>{
    const {logs}=exercise(Array(72).fill(32000000));
    const snap=(name,l)=>'I 12:34:56.012 ['+name+'] [Bridge.js:34] [PolySpecs] '+l;
    const simulator=logs.map(l=>snap('Simulator 2',l));
    const source=simulator.flatMap((v,i)=>[snap('Preview 1',logs[i]),v]);
    assert.equal(readFrameLog(source,{simulator:true}).entries.length,72);
    assert.throws(()=>readFrameLog(source),/Mixed/);
    assert.throws(()=>readFrameLog(logs.slice(1)),/Missing/);
    assert.throws(()=>readFrameLog(logs.concat(logs)),/Multiple/);
    assert.throws(()=>readFrameLog([logs[0],logs[2]]),/Gap/);
    assert.throws(()=>readFrameLog([logs[0],logs[1].slice(0,logs[1].lastIndexOf(' '))]),/block/);
    assert.throws(()=>readFrameLog([logs[0],'Frame intervals | 1 1 22:23']),/duration/);
    assert.throws(()=>readFrameLog(exercise([2000000000,-5]).logs),/Clock changed/);
    assert.deepEqual(exercise([3000000000],3,1/30,{}).logs,[]);
});
test('the target comparison uses measured values before rounding the display',()=>{
    const r=frameSummary(readFrameLog(exercise(Array(30).fill(33333334),0).logs));
    assert.equal(r.fps.toFixed(1),'30.0');assert.equal(r.meetsRate,false);assert.equal(r.meetsP95,false);
});

test('one ten-minute device log can be scored against 30 and 45 fps without changing the window',()=>{
    // Synthetic intervals. A quarter of the last minute at 30 Hz is enough
    // to change the mean without making the 95th percentile fail.
    const entries=[...Array(60).fill([60000000,1000000]),...Array(26325).fill([22222222,7000000]),
        ...Array(460).fill([33333333,10000000])];
    const run={entries,clock:'ns',source:'Log'};
    const baseline=frameSummary(run,{skip:60,seconds:600,target:30});
    const release=frameSummary(run,{skip:60,seconds:600,target:45});
    assert.equal(baseline.elapsedNs,release.elapsedNs);
    assert.equal(baseline.count,release.count);
    assert.equal(release.count,26325+451);
    assert.equal(baseline.missed,0);
    assert.equal(baseline.meetsRate,true);
    assert.equal(release.missed,451);
    assert.equal(release.meetsRate,false);
    assert.equal(release.meetsP95,true);
    assert.equal(frameSummary({entries:Array(30).fill([22222223,1])},{target:45}).meetsP95,false);
});

test('duration windows use wall time after warmup and include the crossing frame in full',()=>{
    const run={clock:'ns',source:'Log',entries:[[5000000000,1],...Array(17999).fill([33333333,2000]),
        [240000000,230000000],[850000000,0]]};
    const r=frameSummary(run,{skip:1,seconds:600});
    assert.equal(r.count,18000);
    assert.equal(r.slowest,18001);
    assert.equal(r.elapsedNs,17999*33333333+240000000);
    assert.equal(r.frameMs.peak,240);
    assert.equal(r.meetsRate,false);
    assert.equal(r.meetsP95,true);
    const exact={entries:[[250000000,1],[250000000,2],[1000000000,3]]};
    assert.equal(frameSummary(exact,{seconds:.5}).count,2);
    assert.throws(()=>frameSummary(run,{skip:1,seconds:602}),/Incomplete duration/);
    assert.throws(()=>frameSummary(run,{count:3,seconds:600}),/either/);
    for(const seconds of [0,-1,NaN,Infinity,1e-11,'1'])
        assert.throws(()=>frameSummary(run,{seconds}),/duration/);
});

test('paired comparisons preserve individual regressions and compute changes inside each pair',()=>{
    const session=(ms,tick=1,n=10)=>({source:'Simulator 1',clock:'ns',entries:Array(n).fill([ms*1e6,tick*1e6])});
    const a=[session(10,3),session(30,4),session(80,21)];
    const b=[session(11,1),session(50,14),session(30,5)];
    b[0].source='Simulator 3';
    const report=compareFrameRuns(a,b,{target:30});
    assert.equal(report.pairs.length,3);
    assert.equal(report.pairs[1].after.missed,10);
    assert.equal(report.pairs[1].delta.missedFraction,1);
    assert.equal(report.medianChange.frameP95Ms,1);
    assert.equal(report.medianChange.tickP95Ms,-2);
    assert.equal(report.meetsRate,false);
    assert.equal(report.meetsP95,false);
    const timed=compareFrameRuns([session(10),session(16)],[session(20),session(32)],{seconds:.1});
    assert.deepEqual(timed.pairs.map(p=>[p.before.count,p.after.count]),[[10,5],[7,4]]);
    assert.equal(timed.medianChange.frameP95Ms,13);
    assert(timed.meetsRate&&timed.meetsP95);
    assert.throws(()=>compareFrameRuns(a,b.slice(0,2)),/baseline/);
    assert.throws(()=>compareFrameRuns(a,[...b.slice(0,2),session(1,1,11)]),/Unequal/);
    assert.throws(()=>compareFrameRuns(a,[...b.slice(0,2),{...session(3),source:'Preview 1'}]),/Mixed/);
    assert.throws(()=>compareFrameRuns(a,[...b.slice(0,2),{...session(3),clock:'ms'}]),/Mixed/);
});

test('CLI pairs uninterrupted logs in order and refuses a reused log or short capture',t=>{
    const dir=mkdtempSync(join(tmpdir(),'polyspecs-pairs-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const paths=[50,40,32,36].map(ms=>{
        const f=join(dir,ms+'.log');
        writeFileSync(f,exercise(Array(96).fill(ms*1e6)).logs.join('\n'));
        return f;
    });
    const cmd=(...args)=>spawnSync(process.execPath,[
        'Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs',...args
    ],{encoding:'utf8'});
    const [a,b,c,d]=paths;
    assert.equal(cmd('--baseline',a,a).status,1);
    assert.equal(cmd('--baseline',a,b,c).status,1);
    assert.equal(cmd('--seconds','600',a).status,1);
    assert.equal(cmd('--seconds','2','--baseline',a,c,'--require').status,0);
    const r=cmd('--baseline',a,'--baseline',b,c,d,'--count','48','--require');
    assert.equal(r.status,2);
    const report=JSON.parse(r.stdout);
    assert.deepEqual(report.pairs.map(p=>p.delta.frameP95Ms),[-18,-4]);
    assert.equal(report.medianChange.frameP95Ms,-11);
});

test('CLI distinguishes mixed streams, missing coverage and a measurable slowdown',t=>{
    const dir=mkdtempSync(join(tmpdir(),'polyspecs-frames-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const trace=join(dir,'preview.log');
    const run=exercise(Array(96).fill(40000000));
    writeFileSync(trace,run.logs.flatMap(line=>['[Preview 1] [PolySpecs] '+line,
        '[Simulator 8] [PolySpecs] '+line]).join('\n'));
    const cmd=(...opts)=>spawnSync(process.execPath,[
        'Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs',trace,...opts
    ],{encoding:'utf8'});
    assert.equal(cmd().status,1);
    assert.equal(cmd('--simulator','--count','97').status,1);
    const result=cmd('--simulator','--skip','24','--count','60','--require');
    assert.equal(result.status,2);
    const stats=JSON.parse(result.stdout);
    assert.equal(stats.fps,25);assert.equal(stats.source,'Simulator 8');
    assert.equal(stats.elapsedNs,2400000000);assert.equal(stats.missed,60);
    assert.equal(cmd('--simulator','--target','25','--require').status,0);
});

test('Updraft timing covers every completed interval of the signed route, including startup',()=>{
    const raw=JSON.parse(readFileSync('Validation/simulator/intervals.json','utf8'));
    const {entries,summary}=flight(raw);
    assert.equal(summary.skip,0);
    assert.equal(summary.count,entries.length);
    const elapsed=entries.reduce((t,[ns])=>t+ns,0);
    assert.equal(summary.elapsedNs,elapsed);
    const missed=entries.filter(([ns])=>ns>1e9/30).length;
    assert.equal(summary.missed,missed);
    assert.equal(summary.meetsRate,entries.length*1e9>=30*elapsed);
    assert.equal(summary.meetsP95,missed*20<=entries.length);
    assert.ok(flightNote({summary}).includes(summary.fps.toFixed(2)+' fps'));
    for(const edit of [
        x=>x.signatureVerified=false,
        x=>x.comparison.sources['Interop/UpdraftTrace.js']='0'.repeat(64),
        x=>x.checkpoints=x.checkpoints.filter(line=>!line.endsWith('3 deliveries PASS')),
        x=>x.comparison.entries.shift(),
        x=>x.comparison.entries[0]=[3,4],
        x=>x.comparison.summary.meetsRate=!x.comparison.summary.meetsRate,
        x=>x.comparison.summary.meetsP95=!x.comparison.summary.meetsP95,
        x=>x.comparison.summary=frameSummary({source:x.runner,...x.comparison},{skip:1}),
        x=>x.comparison.summary=frameSummary({source:x.runner,...x.comparison},{target:25})
    ]){
        const copy=structuredClone(raw);
        edit(copy);
        assert.throws(()=>flight(copy));
    }
});

test('the five Simulator runs use the same measurement window and repeat the same signed controls',()=>{
    const record=JSON.parse(readFileSync('Validation/Fixtures/flight/controls.json'));
    const reference=JSON.parse(readFileSync('Validation/simulator/intervals.json'));
    assert.deepEqual([record.runner,record.unity,record.skip,record.count],[reference.runner,reference.unity,60,180]);
    const files=['Editor/CadenceTrials.cs','Interop/CadenceTrace.js',...Object.keys(reference.comparison.sources)];
    assert.deepEqual(Object.keys(record.sources).sort(),files.sort());
    for(const file of files)assert.equal(record.sources[file],createHash('sha256').update(readFileSync('Validation/'+file)).digest('hex'));
    const {cube,hands,updraft}=record.builds;
    for(const [k,v] of Object.entries(updraft))assert.equal(reference[k],v,k);
    assert.notEqual(hands.scriptSha256,cube.scriptSha256);
    assert.notEqual(hands.packageSha256,cube.packageSha256);
    for(const [model,build] of Object.entries(record.builds)){
        assert.equal(build.signatureVerified,true);
        assert(build.packageBytes>0&&build.packageBytes<=25000000);
        if(model!=='updraft'){
            assert.equal(build.packageId,'dev.polyspecs.tests.cadence'+model);
            assert.deepEqual([build.objects,build.triangles,build.scripts],[model==='cube'?2:3,12,0]);
        }
    }
    assert.deepEqual(record.runs.map(r=>r.model),['cube','hands','updraft','hands','cube']);
    const manual=readFileSync('Validation/README.md','utf8');
    const labels=['Cube','With hands','Updraft','With hands','Cube'];
    for(const [i,run] of record.runs.entries()){
        assert(['ns','ms'].includes(run.clock));
        assert(run.entries.every(x=>x.length===2&&x.every(Number.isSafeInteger)&&x[0]>=x[1]&&x[1]>=0));
        const s=frameSummary(run,record);
        const row=['',i+1,labels[i],s.fps.toFixed(3),s.frameMs.p95.toFixed(2),s.tickMs.p95.toFixed(2),s.missed,''].join(' | ').trim();
        assert(manual.includes(row),row);
    }
});

test('An average near 30 fps and a long tail have independent release verdicts',()=>{
    const data={fps:29.9999,frameMs:{p95:33.8},meetsRate:false,meetsP95:false,count:180};
    const note=changes=>flightNote({summary:{...data,...changes}});
    assert.match(note(),/missed .*just under 30 fps.*above the 33.3 ms budget/);
    assert.match(note({fps:30.0001,meetsRate:true}),/met .*just over 30 fps.*above the 33.3 ms budget/);
    assert.match(note({fps:30,meetsRate:true,meetsP95:true,frameMs:{p95:33}}),/met .*30.00 fps.*within the 33.3 ms budget/);
    assert.match(note({fps:28.5,meetsP95:true,frameMs:{p95:32}}),/missed .*28.50 fps.*within the 33.3 ms budget/);
});
