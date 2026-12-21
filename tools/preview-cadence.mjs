// A second run of the SAME signed Lens. Only its wall clock intervals
// may differ. Keep one copy of the gameplay transcript in the release.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyExample} from './example-measures.mjs';

const names=['bricktiles','tilepalette','digtiles','cascade','patterns'];
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const base=label=>read('Validation/simulator/'+label+'.json');
const result=(proof,microseconds)=>({...proof,comparison:{...proof.comparison,microseconds}});
const summary=m=>({...m,met:m.fps>=30&&m.late*20<=m.intervals});

export function captureCadence(directory){
    const samples={};
    for(const label of names){
        const original=base(label),again=read(join(directory,label+'.json'));
        verifyExample(original);
        verifyExample(again);
        const {microseconds}=again.comparison;
        assert.deepEqual(again,result(original,microseconds),'Different gameplay or build for '+label);
        samples[label]={packageSha256:original.packageSha256,original:hash(original),
            repeated:hash(result(original,microseconds)),microseconds};
    }
    const proof={baselineLimit:30,repeatLimit:60,samples};
    compareCadence(proof);
    return proof;
}

export function compareCadence(proof){
    assert.equal(proof.baselineLimit,30);
    assert.equal(proof.repeatLimit,60);
    assert.deepEqual(Object.keys(proof.samples).sort(),[...names].sort());
    return names.map(label=>{
        const original=base(label),row=proof.samples[label];
        assert.equal(row.packageSha256,original.packageSha256);
        assert.equal(row.original,hash(original));
        const again=result(original,row.microseconds);
        assert.equal(row.repeated,hash(again));
        assert.notEqual(row.repeated,row.original);
        const baseline=verifyExample(original),repeat=verifyExample(again);
        return {label,baseline:summary(baseline.timing),repeat:summary(repeat.timing)};
    });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const directory=process.argv[2];
    if(directory)console.log(JSON.stringify(captureCadence(directory)));
    else console.log(JSON.stringify(compareCadence(read('Validation/preview-cadence.json')),null,2));
}
