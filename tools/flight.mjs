// A recorded flight is one short Simulator measurement. Keep it separate
// from hardware timings and from the fixed compatibility score.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {editorOf} from './unity-version.mjs';

export function flight(record=JSON.parse(readFileSync('Validation/simulator/intervals.json','utf8'))){
    assert.equal(record.runner,'Lens Studio Simulator');
    assert.equal(record.packageId,'dev.polyspecs.tests.intervals');
    assert.equal(record.mode,'Standalone');
    assert.equal(record.unity,editorOf());
    assert.equal(record.signatureVerified,true);
    assert.equal(record.errors,0);
    assert(Number.isSafeInteger(record.packageBytes)&&record.packageBytes>0&&record.packageBytes<=25000000);
    for(const key of ['packageSha256','scriptSha256'])assert.match(record[key],/^[a-f0-9]{64}$/);
    const goal='Updraft | hover, cancelled drag, two hands, ray, poke, midair reset and 3 deliveries PASS';
    assert.equal(record.checkpoints.filter(s=>s===goal).length,1);
    const {name,sources,clock,entries,summary}=record.comparison;
    assert.equal(name,'Updraft');
    assert.deepEqual(Object.keys(sources).sort(),['Editor/IntervalTrials.cs','Interop/UpdraftTrace.js']);
    for(const [file,hash] of Object.entries(sources)){
        assert.equal(hash,createHash('sha256').update(readFileSync('Validation/'+file)).digest('hex'),file);
    }
    assert(['ns','ms'].includes(clock));
    assert(Array.isArray(entries)&&entries.length>=48);
    for(const pair of entries){
        assert(Array.isArray(pair)&&pair.length===2&&pair.every(Number.isSafeInteger));
        assert(pair[0]>=pair[1]&&pair[1]>=0);
    }
    const complete=frameSummary({source:record.runner,clock,entries});
    assert.equal(complete.skip,0);
    assert.deepEqual(summary,complete);
    return {entries,summary:complete};
}

export function flightNote({summary:s}=flight()){
    const result=s.meetsRate?'met':'missed',tail=s.meetsP95?'within':'above';
    const rate=s.fps!==30&&s.fps.toFixed(2)==='30.00'?(s.fps<30?'just under 30':'just over 30'):s.fps.toFixed(2);
    return 'The [Updraft flight](Performance.md#inspect-a-flight) completed three deliveries in the Simulator. '+
        'It '+result+' the 30 fps average target at **'+rate+' fps** over '+s.count+' intervals. '+
        'Frame p95 was '+s.frameMs.p95.toFixed(2)+' ms, '+tail+' the 33.3 ms budget. Device performance remains a separate check.';
}
