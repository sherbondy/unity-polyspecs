// Each beforeTick mark names the last completed Unity frame. The clock
// starts at the end of update 1, so interval 1 ends with update 2. Include
// slow frames while loading. The explicit drain only flushes the final block.
import assert from 'node:assert/strict';
import {readFrameLog,frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

export function routeSummary(prints,{name,marks,windows}){
    const rows=prints.filter(p=>p.includes('[PolySpecs] '));
    const label=name+' timing',done=label+' complete PASS';
    const lines=rows.map(p=>p.slice(p.indexOf('[PolySpecs] ')+12).trim());
    const end=lines.indexOf(done);
    assert(end>=0&&end===lines.lastIndexOf(done),'Require one completed route');
    const session=new Set(rows.map(s=>s.match(/\[Simulator (\d+)\]/)?.[1]));
    assert(session.size===1&&!session.has(undefined),'Mixed Simulator sessions');
    assert.equal(lines.filter(l=>/\bready \| \d+ objects\b/.test(l)).length,1,'Require one startup');
    const checkpoints={},order=[];
    let last=1;
    for(const [i,line] of lines.entries()){
        if(!line.startsWith(label+' | '))continue;
        const m=/^([a-z]+) ([1-9]\d*)$/.exec(line.slice(label.length+3));
        assert(m&&Number.isSafeInteger(+m[2])&&i<end&&+m[2]>last,'Invalid or out-of-order mark');
        order.push(m[1]);
        checkpoints[m[1]]=last=+m[2];
    }
    assert.deepEqual(order,[...marks,'drained'],'Missing or duplicate mark');
    const finish=checkpoints[marks.at(-1)];
    assert.equal(checkpoints.drained-finish,24,'Incomplete drain');
    const active=rows.slice(0,end);
    const run=readFrameLog(active,{simulator:true});
    run.source='Lens Studio Simulator';
    assert(run.entries.length>=finish-1&&run.entries.length<checkpoints.drained,'Invalid route length');
    const summary=frameSummary(run,{count:finish-1});
    const sections={};
    for(const [section,[a,b]] of Object.entries(windows)){
        const start=a===null?1:checkpoints[a],stop=checkpoints[b];
        assert(stop>start&&stop<=finish,'Invalid measurement section');
        sections[section]=frameSummary(run,{skip:start-1,count:stop-start});
    }
    return {name,checkpoints,clock:run.clock,entries:run.entries,summary,sections};
}

export const wellPass='Lightwell | 3 circuits, 15 ray and 15 poke choices, hint, undo, reset and replay PASS';
export const wellWindows={name:'Lightwell',marks:['play','solve','first','second','third','replay'],
    windows:{play:['play','replay'],controls:['play','solve'],first:['solve','first'],
        second:['first','second'],third:['second','third']}};
export function wellSummary(prints){
    const result=routeSummary(prints,wellWindows);
    const lines=prints.map(s=>s.split('[PolySpecs] ').at(-1).trim());
    const win=lines.indexOf(wellPass);
    assert(win>lines.indexOf('Lightwell timing | replay '+result.checkpoints.replay)&&
        win===lines.lastIndexOf(wellPass)&&win<lines.indexOf('Lightwell timing | drained '+result.checkpoints.drained),
        'Expected one complete Lightwell run with both input paths');
    return result;
}

export const boardWindows={name:'Board',marks:['select','ready','press','swipe','settled'],
        windows:{startup:[null,'ready'],transition:['select','ready'],play:['ready','settled'],
            interaction:['press','settled'],cascade:['swipe','settled']}};
// The work budget includes fractional block costs. Share this exact
// success marker with the timing, cold start and repeated swipe checks.
export const boardAction=/^Level select, 85 cells, ray swipe, move spent, peak \d+(?:\.\d+)? blocks PASS$/;
export const boardIdle=/^Board idle with [1-9]\d* legal moves PASS$/;
export function boardSummary(prints){
    const result=routeSummary(prints,boardWindows);
    const messages=prints.map(s=>s.split('[PolySpecs] ').at(-1).trim());
    const settled=messages.indexOf('Board timing | settled '+result.checkpoints.settled);
    const swipe=messages.indexOf('Board timing | swipe '+result.checkpoints.swipe);
    const finished=messages.indexOf('Board timing | drained '+result.checkpoints.drained);
    const effect=/^Hold ([1-9]\d*) and refraction ([1-9]\d*) effect frames PASS$/;
    const action=boardAction;
    const legal=messages.findIndex(s=>boardIdle.test(s));
    assert.equal(messages.filter(s=>boardIdle.test(s)).length,1,'Expected the next legal moves after the cascade');
    assert.equal(messages.filter(s=>effect.test(s)).length,1,'Expected hold and refraction');
    assert.equal(messages.filter(s=>action.test(s)).length,1,'Expected an 85-cell board and one spent move');
    assert(swipe<legal&&legal<messages.findIndex(s=>effect.test(s))&&messages.findIndex(s=>effect.test(s))<settled&&
        settled<messages.findIndex(s=>action.test(s))&&messages.findIndex(s=>action.test(s))<finished,
        'Checkpoints do not span the successful input');
    return result;
}

export function physicsWindows(names){
    assert(Array.isArray(names)&&names.length>=1&&names.length<=8);
    assert(names.every(n=>/^[A-Za-z0-9_ ()-]+$/.test(n)&&n!=='__proto__')&&new Set(names).size===names.length);
    const marks=[...'abcdefgh'.slice(0,names.length)];
    // First mark follows 60 updates. The transition update after each mark
    // belongs to the following scene. Never drop it from the capture.
    const windows=Object.fromEntries(names.map((n,i)=>[n,[marks[i-1]??null,marks[i]]]));
    return {name:'Physics',windows,marks};
}
export function solverMessages(prints){
    const events=prints.filter(x=>x.includes('[PolySpecs] Physics2D | ')).map(x=>x.split('[PolySpecs] Physics2D | ').at(-1).trim());
    assert.deepEqual(events,['native Box2D available'],'Native solver must start once and remain available');
    return events;
}
export function physicsSummary(prints,names){
    const config=physicsWindows(names);
    const result=routeSummary(prints,config);
    const samples=prints.filter(p=>p.includes('[PolySpecs] Physics steps | '));
    assert.equal(samples.length,names.length,'Missing solver counters');
    result.steps=Object.fromEntries(names.map((n,i)=>{
        const line=samples[i].split('[PolySpecs] ').at(-1).trim();
        const match=/^Physics steps \| ([a-h]) (\d+) (\d+)$/.exec(line);
        assert(match&&match[1]===config.marks[i]&&Number.isSafeInteger(+match[2]+ +match[3]),'Invalid solver counters');
        const at=prints.indexOf(samples[i]);
        assert(at>=0&&at<prints.findIndex(p=>p.includes('Physics timing | '+match[1]+' ')));
        return [n,{native:+match[2],script:+match[3]}];
    }));
    for(const [i,key] of config.marks.entries())
        assert.equal(result.checkpoints[key],60+i*61,'Unexpected physics trial length');
    const matches=prints.filter(line=>/\| physics catalog PASS\s*$/.test(line));
    assert.equal(matches.length,1);
    const text=matches[0].split('[PolySpecs] ').at(-1).trim();
    const pass=/^(\d+) scenes \| (\d+) frames \| (\d+) controls \| physics catalog PASS$/.exec(text);
    assert(pass&&+pass[1]===names.length&&+pass[2]===names.length*60&&+pass[3]<=names.length);
    const index=prints.indexOf(matches[0]);
    assert(prints.findIndex(s=>s.includes('Physics timing | '+config.marks.at(-1)+' '))<index&&
        prints.findIndex(s=>s.includes('Physics timing | drained '))>index,'Missing outcome before drain');
    assert.equal(result.summary.count,Object.values(result.sections).reduce((n,s)=>n+s.count,0));
    return result;
}


export const rallyWindows={name:'Rally',marks:['drive','reverse','first','second','third','reset'],
        windows:{startup:[null,'drive'],driving:['drive','third'],overshoot:['drive','reverse'],
            recovery:['reverse','first'],middle:['first','second'],finish:['second','third'],poke:['third','reset']}};
export function rallySummary(prints,backend){
    assert(['script','native'].includes(backend),'Check the expected solver');
    const result=routeSummary(prints,rallyWindows);
    const lines=prints.map(p=>p.split('[PolySpecs] ').at(-1).trim());
    const solver=lines.filter(p=>p.startsWith('Rally solver | '));
    assert.equal(solver.length,1,'Expected one completed physics trace');
    const m=/^Rally solver \| (\d+) (\d+)$/.exec(solver[0]);
    assert(m&&Number.isSafeInteger(+m[1]+ +m[2]));
    const steps={native:+m[1],script:+m[2]};
    assert(steps[backend]>0&&steps.native+steps.script===steps[backend],'Solver did not remain active');
    const outcome='Dusk Rally ray overshoot, reverse, 3 stops, poke reset PASS';
    let last=-1;
    for(const key of ['drive','reverse','first','second','third','reset','drained']){
        const at=lines.indexOf('Rally timing | '+key+' '+result.checkpoints[key]);
        const n=['first','second','third'].indexOf(key);
        if(n>=0){
            const message='Dusk Rally parked '+(n+1)+'/3';
            const j=lines.indexOf(message);
            assert(j===lines.lastIndexOf(message)&&j>last&&j<at,'Unexpected stop');
        }
        if(key==='reset')assert(lines.indexOf(solver[0])>last&&lines.indexOf(solver[0])<at);
        if(key==='drained'){
            const j=lines.indexOf(outcome);
            assert(j===lines.lastIndexOf(outcome)&&j>last&&j<at,'Expected a successful poke reset');
        }
        last=at;
    }
    assert.equal(result.summary.elapsedNs,result.sections.startup.elapsedNs+
        result.sections.driving.elapsedNs+result.sections.poke.elapsedNs);
    return {...result,backend,steps};
}
// Cross-check nine physical quantities for every body on every step.
// Simulator observations are signed integers at a resolution of 1e-6.
export function effectorSummary(prints,reference){
    const rows=prints.filter(s=>s.includes('[PolySpecs] '));
    const sessions=new Set(rows.map(s=>s.match(/\[Simulator (\d+)\]/)?.[1]));
    assert(sessions.size===1&&!sessions.has(undefined),'Mixed effector sessions');
    const lines=rows.map(s=>s.split('[PolySpecs] ').at(-1).trim()).filter(s=>
        /^Effector (?:bodies|points|checks) |^60 native effector steps/.test(s));
    assert.equal(lines.length,123);
    assert.equal(lines[0],'Effector bodies | '+JSON.stringify(reference.names));
    assert.equal(reference.names.length,14);
    assert.equal(new Set(reference.names).size,14);
    assert.equal(reference.checks,10);
    assert.equal(reference.rows.length,60);
    assert.equal(lines.at(-1),'60 native effector steps, 840 poses PASS');
    const peak=[0,0,0,0,0,0];
    let cursor=1;
    for(let step=1;step<=60;step++){
        if(step===40)assert.equal(lines[cursor++],'Effector checks 10/10 PASS');
        const expected=reference.rows[step-1];
        assert.equal(expected.step,step);
        assert.equal(expected.poses.length,14);
        for(let half=0;half<2;half++){
            const prefix='Effector points | '+step+' '+half+' ';
            const line=lines[cursor++];
            assert(line.startsWith(prefix),'Missing '+prefix);
            const sample=JSON.parse(line.slice(prefix.length));
            assert(Array.isArray(sample)&&sample.length===7);
            for(const [index,values] of sample.entries()){
                const target=expected.poses[index+half*7];
                assert(Array.isArray(values)&&values.length===9&&values.every(Number.isSafeInteger));
                assert(target.length===9&&target.every(Number.isFinite));
                const diff=values.map((n,i)=>n/1e6-target[i]);
                const errors=[Math.hypot(diff[0],diff[1])*1000,
                    Math.abs(((diff[2]+180)%360+360)%360-180),Math.hypot(diff[3],diff[4]),
                    Math.abs(diff[5]),Math.hypot(diff[6],diff[7]),Math.abs(diff[8])];
                errors.forEach((n,i)=>peak[i]=Math.max(peak[i],n));
            }
        }
    }
    assert(peak.every((n,i)=>n<[.12,.03,.0003,.06,.01,.002][i]),
        'Effector comparison exceeded tolerance '+JSON.stringify(peak));
    const [positionMm,angleDegrees,velocity,angularVelocity,force,torque]=peak;
    return {nativeSteps:60,scriptSteps:0,bodies:14,poses:840,checks:10,
        maxError:{positionMm,angleDegrees,velocity,angularVelocity,force,torque}};
}
