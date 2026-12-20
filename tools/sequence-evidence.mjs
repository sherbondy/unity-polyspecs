// Measure the same seven source scenes loaded in the same process.
// The observer gets the clock and control plan. Keep every expected state
// in the verifier, outside the Lens and the player.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {requireComparison} from './simulator-receipt.mjs';
import {motion,cadence} from './playthroughs.mjs';

const read=file=>readFileSync(file,'utf8');
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const lock='playthrough.lock.json',plan='Fixtures/playthrough.json',driver='Interop/SequenceTrace.js';
const checkFiles=['Runtime/SequenceCapture.cs','Editor/SequenceTrials.cs','Editor/SeriesPlayer.cs'];
const asset=file=>join('Validation',file);
const fixture=file=>JSON.parse(read(asset(file)));
const input=fixture(plan),pins=fixture(lock);
const original=id=>'Fixtures/playthroughs/'+id+'.json';
const labels=input.games.map(g=>g.label);
const sources=()=>Object.fromEntries([...checkFiles,driver,lock,plan,...labels.map(original)]
    .map(f=>[f,hash(asset(f))]));
const end='Sequence | six routes, seven levels complete';

function schedule(ref){
    const shots=ref.map(e=>e.opening),t=shots[0];
    const initial={time:t.time,unscaledTime:t.unscaled,deltaTime:t.dt,unscaledDeltaTime:t.realDt,
        fixedTime:t.fixedTime,fixedUnscaledTime:t.fixedUnscaled,frameCount:t.rendered,
        smoothDeltaTime:t.smooth,realtimeSinceStartup:t.elapsed};
    return {initial,frames:shots.map(x=>x.rendered),...input};
}
const extension=ref=>'const polySessions='+JSON.stringify(schedule(ref))+';\n'+read(asset(driver)).trim();

function summarize(reference,rows,intervals){
    assert.deepEqual(reference.map(r=>r.label),labels);
    assert.deepEqual(rows.map(r=>r.label),input.games.flatMap(g=>g.steps.map(()=>g.label)));
    const start=reference[0].opening;
    let offset=0,previous=0;
    const levels=reference.map(({label,file,opening:t,clock,finished,rows:expected})=>{
        assert.match(pins.Playroom.files[file],/^[a-f0-9]{64}$/);
        const single=fixture(original(label));
        assert.equal(file,single.file);
        assert(clock.length===2&&clock.every(Number.isFinite));
        assert(Number.isSafeInteger(t.rendered)&&t.rendered>previous);
        assert(Math.abs(t.time-clock[0]-1/input.rate)<1e-7);
        assert(Math.abs((t.time-start.time)*input.rate-(t.rendered-start.rendered))<1e-5);
        assert(Math.abs(t.dt-1/input.rate)<1e-7);
        assert(t.fixedTime>=clock[1]&&t.fixedTime<=t.time&&clock[1]<=clock[0]);
        for(const name of ['smooth','unscaled','fixedUnscaled','realDt','elapsed'])
            assert(Number.isFinite(t[name])&&t[name]>=0);
        assert.equal(finished,t.rendered+expected.at(-1).frame);
        previous=finished;
        const observed=rows.slice(offset,offset+expected.length).map(({label,...row})=>row);
        offset+=expected.length;
        const steps=motion(label,observed,expected);
        // Keep the independent Editor baseline visible. Report discrete
        // differences even when player and simulator agree at those steps.
        const editorDifferences=[];
        for(const [i,{poses,...fields}] of expected.entries()){
            const {poses:other,...target}=single.rows[i];
            for(const name of Object.keys(target)){
                if(!isDeepStrictEqual(fields[name],target[name]))
                    editorDifferences.push({step:i,field:name,editor:target[name],player:fields[name]});
            }
        }
        return {label,steps,editorDifferences};
    });
    assert.equal(offset,rows.length);
    assert.equal(intervals.length,previous-start.rendered);
    const steps=levels.flatMap(g=>g.steps);
    return {levels,within:steps.filter(g=>!g.missed.length).length,total:steps.length,
        maxPosition:Math.max(...steps.map(g=>g.position)),maxDegrees:Math.max(...steps.map(g=>g.angle)),
        // Include the first tick, all activation waits and all level changes.
        intervals:intervals.length,...cadence(intervals)};
}

export function verifySequence(proof){
    requireComparison(proof,'sequence','sequence');
    assert.equal(proof.checkpoints.filter(v=>v===end).length,1);
    assert.equal(proof.unity,pins.unity);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    for(const [name,count] of [['entered','emittedMethods'],['reached','slots']])
        assert(Number.isInteger(proof.usage[name])&&proof.usage[name]>=1&&proof.usage[name]<=proof.usage[count]);
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources());
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(q.commit,pins.Playroom.commit);
    assert.deepEqual(q.input,schedule(q.reference));
    const result=summarize(q.reference,q.rows,q.microseconds);
    assert.deepEqual(q.result,result);
    return result;
}

function fromPlayer(lab,id){
    assert.match(id,/^Sequence-[a-f0-9]{32}\/Trace-[a-f0-9]{32}$/);
    const player=join(lab,'Builds',id);
    assert.equal(realpathSync(player),player);
    assert.equal(hash(join(player,'..','Playthrough.json')),hash(asset(plan)));
    for(const [name,sha] of Object.entries(pins.Playroom.files))assert.equal(hash(join(lab,name)),sha,name);
    for(const name of checkFiles)assert.equal(hash(join(lab,'AgentScripts',basename(name))),hash(asset(name)),name);
    return labels.map(label=>({label,...JSON.parse(read(join(player,label+'.json')))}));
}

export function captureSequence(lines,proof,folder){
    const lab=resolve(folder,'../../..');
    const reference=fromPlayer(lab,read(join(lab,'Inputs/sequence-source.txt')).trim());
    const source=extension(reference);
    assert.equal(read(join(lab,'Inputs/SequenceTrace.js')).trim(),source);
    assert(read(join(folder,'Assets/Bridge.js')).includes(source),'Different clock or sequence observer');
    assert.equal(lines.filter(s=>s===end).length,1);
    const rows=[],microseconds=[];
    const data='Sequence data ',pace='Sequence intervals ';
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
    proof.checkpoints.push(end);
    proof.comparison={sources:sources(),player:'StandaloneOSX',commit:pins.Playroom.commit,
        input:schedule(reference),reference,rows,microseconds,result:summarize(reference,rows,microseconds)};
    verifySequence(proof);
}

// Run after the native capture, before exporting the Lens.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const lab=realpathSync('.work/Unity67/Playroom');
    const id=process.argv[2]??'';
    const ref=fromPlayer(lab,id);
    const dir=join(lab,'Inputs');
    assert.equal(dir,realpathSync(dir));
    writeFileSync(join(dir,'SequenceTrace.js'),extension(ref)+'\n');
    writeFileSync(join(dir,'sequence-source.txt'),id+'\n');
}
