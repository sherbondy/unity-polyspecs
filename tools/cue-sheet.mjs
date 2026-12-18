// The reference belongs to the Unity test, outside the exported Lens.
// Compare every callback argument in invocation order, including duplicates.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
const source='Playground/Assets/BridgeChecks/Runtime/CueSheetTrial.cs';
const capture='Playground/Assets/BridgeChecks/PlayMode/CueSheetChecks.cs';
const exporter='Validation/Editor/CueSheetTrials.cs';
const observer='Validation/Interop/CueSheetTrace.js';
const reference='Validation/Fixtures/cue-sheet/reference.json';
const sources=()=>Object.fromEntries([source,capture,exporter,observer].map(key=>[key,sha(read(key))]));
const marker='Cue Sheet | callbacks, graph, curves, legacy states, blend spaces and pooling PASS';
const start='Cue Sheet events ';

export function cueValues(lines){
    const stream=lines.filter(row=>row.startsWith('Cue Sheet '));
    assert.equal(stream.at(-1),marker);
    let callbacks=0;
    const trace=[];
    for(const row of stream.slice(0,-1)){
        assert(row.startsWith(start));
        const chunk=JSON.parse(row.slice(start.length));
        assert.equal(chunk.index,trace.length);
        assert.equal(chunk.index%64,0);
        if(!callbacks)callbacks=chunk.callbacks;
        assert(Number.isSafeInteger(callbacks)&&callbacks>0&&callbacks===chunk.callbacks);
        assert(Array.isArray(chunk.trace)&&chunk.trace.length>0&&chunk.trace.length<=64&&chunk.trace.every(Number.isSafeInteger));
        trace.push(...chunk.trace);
    }
    assert(trace.length>0);
    return {callbacks,trace};
}

export function verifyCueSheet(proof){
    requireComparison(proof,'cue-sheet','cuesheet');
    const {comparison}=proof;
    const target=JSON.parse(read(reference));
    assert.equal(proof.unity,target.unity);
    const expected=sources();
    assert.equal(target.trial,expected[source]);
    assert.equal(target.capture,expected[capture]);
    assert.deepEqual(comparison.sources,expected);
    assert.equal(comparison.capture,sha(read(reference)));
    assert.equal(proof.checkpoints.filter(value=>value===marker).length,1);
    assert.deepEqual(comparison.observed,{callbacks:target.callbacks,trace:target.trace});
    return {callbacks:target.callbacks,values:target.trace.length};
}

export function captureCueSheet(lines,proof,folder){
    const script=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    assert.equal(sha(script),proof.scriptSha256);
    assert(script.includes(read(observer).toString().trim()));
    const ref=read(reference);
    assert.deepEqual(JSON.parse(readFileSync(join(folder,'../reference.json'))),JSON.parse(ref));
    proof.comparison={sources:sources(),capture:sha(ref),observed:cueValues(lines)};
    return verifyCueSheet(proof);
}
