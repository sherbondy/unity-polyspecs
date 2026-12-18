import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cueValues,verifyCueSheet} from '../tools/cue-sheet.mjs';

const proof=JSON.parse(readFileSync(new URL('../Validation/simulator/cue-sheet.json',import.meta.url)));
test('The signed Cue Sheet run preserves the Unity event order, curves, clip weights and pool state',()=>{
    assert.deepEqual(verifyCueSheet(proof),{callbacks:60,values:1294});
    for(const mutate of [
        row=>row.errors++,
        row=>row.warningCount++,
        row=>row.packageId+='-other',
        row=>row.comparison.observed.callbacks--,
        row=>row.comparison.observed.trace.pop(),
        row=>row.comparison.observed.trace[9]++,
        row=>row.comparison.observed.trace[499]++,
        row=>row.comparison.observed.trace[585]++,
        row=>row.comparison.capture='0'.repeat(64),
        row=>delete row.comparison.sources['Validation/Interop/CueSheetTrace.js'],
        row=>row.checkpoints=row.checkpoints.filter(s=>!s.startsWith('Cue Sheet |'))
    ]){
        const row=structuredClone(proof);
        mutate(row);assert.throws(()=>verifyCueSheet(row));
    }
});
test('A partial or duplicated animation recording cannot qualify a preview',()=>{
    const {trace,callbacks}=proof.comparison.observed;
    const marker=proof.checkpoints.find(s=>s.startsWith('Cue Sheet |'));
    const chunks=[];
    for(let index=0;index<trace.length;index+=64)chunks.push('Cue Sheet events '+JSON.stringify({
        index,callbacks,trace:trace.slice(index,index+64)
    }));
    assert.deepEqual(cueValues([...chunks,marker]),{trace,callbacks});
    assert.throws(()=>cueValues(chunks));
    assert.throws(()=>cueValues([...chunks,marker,marker]));
    for(let i=0;i<chunks.length;i++){
        const duplicate=chunks.slice();duplicate.splice(i,0,chunks[i]);
        assert.throws(()=>cueValues([...duplicate,marker]));
        const missing=chunks.filter((_,j)=>i!==j);
        if(i<chunks.length-1)assert.throws(()=>cueValues([...missing,marker]));
        else {
            const partial=structuredClone(proof);
            partial.comparison.observed=cueValues([...missing,marker]);
            assert.throws(()=>verifyCueSheet(partial));
        }
    }
});
