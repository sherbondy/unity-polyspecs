import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {verifyPace,libraryPacing} from '../tools/library-pace.mjs';

const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json'));

test('pacing retains all 300 intervals and a separate fixed window from each original scene',()=>{
    const runs=libraryPacing();
    assert.deepEqual(runs.map(r=>r.id),['ccd','fab','leg','vrcontrol','spider','dnpui']);
    for(const {summary,proof} of runs){
        const {entries,all}=proof.comparison;
        assert.equal(all.count,300);
        assert.equal(all.skip,0);
        assert.equal(summary.skip,60);
        assert.equal(summary.count,240);
        const durations=entries.slice(60).map(x=>x[0]);
        assert.equal(summary.elapsedNs,durations.reduce((a,b)=>a+b));
        assert.equal(summary.meetsRate,summary.elapsedNs<=8_000_000_000);
        assert.equal(summary.meetsP95,durations.filter(t=>30*t>1e9).length<=12);
        assert.equal(summary.frameMs.p95,durations.sort((a,b)=>a-b)[227]/1e6);
    }
});

test('reject a different preparation, replay export, shortened session or silent script failure',()=>{
    const live=read('simulator/pace-ccd');
    const reference=read('unity67-library/simulator/render-ccd');
    verifyPace(live,'ccd',reference);
    for(const alter of [
        (p,t)=>t.entries.pop(),(p,t)=>t.entries[0][0]++,(p,t)=>t.entries[75][1]=-1,
        (p,t)=>t.summary.skip++,(p,t)=>t.summary.meetsP95=!t.summary.meetsP95,
        (p,t)=>t.sampled[0].running=0,(p,t)=>t.sampled[1].frame++,(p,t)=>t.faults++,
        (p,t)=>t.sceneSha256='f'.repeat(64),(p,t)=>t.preparedSha256='a'.repeat(64),
        (p,t)=>t.preparedSceneCount--,(p,t)=>t.sources={},
        p=>p.usage=reference.usage,p=>p.packageSha256=reference.packageSha256,
        p=>p.signatureVerified=false,p=>p.unity='6000.2.6f2',p=>p.packageBytes=25_000_001
    ]){
        const sample=structuredClone(live);
        alter(sample,sample.comparison);
        assert.throws(()=>verifyPace(sample,'ccd',reference),undefined,String(alter));
    }
});

test('the timing probe observes real ticks without supplying input or a delta time',()=>{
    const prints=[];
    const call=runInNewContext(readFileSync('Validation/Interop/LibraryPace.js','utf8')+
        '\npolyExtension.beforeTick',{print:t=>prints.push(t)});
    const s=Object.freeze({time:{frameCount:0},exceptionCount:0,active:n=>true,
        nodes:[{scripts:[{$running:true}]}],host:{flushIntervals:()=>300}});
    for(let f=0;f<=350;f++){
        s.time.frameCount=f;
        assert.equal(call(s),undefined);
    }
    assert.equal(prints.length,2);
    assert.equal(prints.at(-1),'[PolySpecs] Library timing complete');
    assert.equal(JSON.parse(prints[0].split('Library timing ')[1]).intervals,300);
});
