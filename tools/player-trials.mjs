// The CLI and signature inventory share a catalog. Client IDs are data,
// never module paths. Readers validate each game's own independent Player
// capture before the Simulator receipt can be written.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

export function indexTrials(catalog){
    assert.equal(catalog.schema,1);
    const cases=new Map();
    for(const group of catalog.groups){
        const {reader,module,format,lab,clients,marker}=group;
        for(const key of [lab,reader])assert.match(key,/^[A-Z][a-zA-Z0-9]+$/);
        assert.match(module,/^[a-z][a-z0-9-]*$/);
        assert(['inline','binary'].includes(format));
        if(marker!==undefined)assert.match(marker,/^[A-Z][a-zA-Z0-9 ]+$/);
        assert(Object.keys(clients).length>0);
        for(const [label,folder] of Object.entries(clients)){
            assert.match(label,/^[a-z][a-z0-9]+$/);
            assert.match(folder,/^[A-Za-z][a-zA-Z0-9]+$/);
            assert(!cases.has(label),'Repeated player '+label);
            cases.set(label,Object.freeze({label,reader,module,format,lab,folder,
                checkpoint:marker?marker+' | ':undefined}));
        }
    }
    return cases;
}

const trials=indexTrials(JSON.parse(readFileSync(new URL('../Validation/players67.json',import.meta.url))));
export const playerTrial=label=>trials.get(label);

async function handlers(trial){
    if(trial.module==='paired-probes'){
        const {comparisons}=await import('./probe-comparisons.mjs');
        assert.equal(trial.lab,trial.reader);
        assert.equal(trial.label,trial.reader.toLowerCase());
        assert.equal(trial.format,'inline');
        return comparisons.reader(trial.reader);
    }
    const suffix=trial.module.endsWith('-traces')?'.mjs':'-measures.mjs';
    const api=await import('./'+trial.module+suffix);
    const capture=api['capture'+trial.reader],verify=api['verify'+trial.reader];
    assert.equal(typeof capture,'function',trial.module);
    assert.equal(typeof verify,'function',trial.module);
    return {capture,verify};
}

function identify(proof){
    const trial=playerTrial(proof.label);
    assert(trial,'Unknown trial');
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+proof.label);
    if(trial.checkpoint)assert(proof.checkpoints.some(x=>x.startsWith(trial.checkpoint)),
        'No completion marker for '+proof.label);
    return trial;
}

export async function captureTrial(lines,proof,parent,report){
    const trial=identify(proof);
    assert.equal(report.packageId,proof.packageId);
    const {capture,verify}=await handlers(trial);
    if(trial.format==='inline'){
        await capture(lines,proof,parent);
        await verify(proof);
        return;
    }
    const pair=await capture(lines,proof,parent,report);
    assert(Buffer.isBuffer(pair)&&pair.length);
    await verify(proof,pair);
    return pair;
}

export async function verifyTrial(proof,pair){
    const trial=identify(proof);
    const {verify}=await handlers(trial);
    if(trial.format==='binary'){
        assert(Buffer.isBuffer(pair)&&pair.length);
        return verify(proof,pair);
    }
    assert.equal(pair,undefined);
    return verify(proof);
}
