// Recompute every time span from the original intervals in the receipt.
// Completed functional checkpoints and the time budget are separate.
import assert from 'node:assert/strict';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {physicsWindows} from './route-intervals.mjs';

export function verifiedRun(data,config){
    const {marks,windows,name}=config;
    assert.equal(data.name,name);
    assert(['ms','ns'].includes(data.clock));
    assert.deepEqual(Object.keys(data.checkpoints),[...marks,'drained']);
    const run={source:'Lens Studio Simulator',clock:data.clock,entries:data.entries};
    assert(Array.isArray(run.entries));
    for(const pair of run.entries){
        assert(Array.isArray(pair)&&pair.length===2&&pair.every(v=>Number.isSafeInteger(v)&&v>=0)&&pair[1]<=pair[0]);
    }
    let last=0;
    for(const mark of marks){
        const n=data.checkpoints[mark];
        assert(Number.isSafeInteger(n)&&n>last);
        last=n;
    }
    assert.equal(data.checkpoints.drained,last+24);
    assert(run.entries.length>=last-1&&run.entries.length<last+24);
    const total=frameSummary(run,{count:last-1});
    assert.deepEqual(data.summary,total);
    assert.deepEqual(Object.keys(data.sections),Object.keys(windows));
    for(const [label,[first,to]] of Object.entries(windows)){
        const start=first?data.checkpoints[first]:1;
        const stop=data.checkpoints[to];
        assert(stop<=last&&stop>start);
        assert.deepEqual(data.sections[label],frameSummary(run,{skip:start-1,count:stop-start}));
    }
    return total;
}

export function verifiedPhysics(data,names){
    const config=physicsWindows(names);
    const summary=verifiedRun(data,config);
    assert.deepEqual(data.solver,['native Box2D available']);
    assert.deepEqual(Object.keys(data.steps),names);
    const reports={};
    let native=0;
    for(const [i,name] of names.entries()){
        assert.equal(data.checkpoints[config.marks[i]],60+i*61);
        const steps=data.steps[name];
        assert.equal(steps.script,0,'Unplanned script physics in '+name);
        assert(Number.isSafeInteger(steps.native)&&steps.native>=0);
        native+=steps.native;
        const {fps,count,frameMs,tickMs,meetsRate,meetsP95}=data.sections[name];
        assert.equal(count,i?61:59);
        reports[name]={fps,count,frameP95:frameMs.p95,tickP95:tickMs.p95,native:steps.native,meetsRate,meetsP95};
    }
    assert(native>0);
    return {summary,native,reports};
}
