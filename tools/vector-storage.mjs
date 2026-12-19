import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {play} from './runtime.mjs';

export function checkStorage(dir){
    const file=resolve(dir);
    const {entry,inputs,expected}=JSON.parse(readFileSync(resolve(file,'expected.json')));
    assert.equal(inputs.length,128);
    assert.equal(expected.length,inputs.length);
    assert.deepEqual(inputs.slice(0,4),[7,0,-2147483648,2147483647]);
    const {tick,state,logs,program}=play(file);
    assert.equal(typeof program[entry],'function');
    let compared=0,maxError=0;
    for(const [frame,seed] of inputs.entries()){
        tick();
        const row=state.run(entry,[seed]);
        assert.equal(expected[frame].length,39);
        assert.equal(row.length,39);
        for(const [lane,value] of expected[frame].entries()){
            // Position and alias checks are integral. Accept only Single
            // roundoff for rotation and direction results from Unity.
            const error=Math.abs(row[lane]-Math.fround(value));
            assert.ok(Number.isFinite(row[lane])&&error<=(lane<24?0:2e-6),
                'frame '+frame+' lane '+lane+' expected '+value+' got '+row[lane]);
            maxError=Math.max(maxError,error);
            compared++;
        }
    }
    assert.deepEqual(logs,[]);
    return {frames:inputs.length,compared,maxError};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
    console.log(checkStorage(process.argv[2]||'Playground/Builds/Captures/vector-storage'));
