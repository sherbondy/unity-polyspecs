import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {play} from './runtime.mjs';

export function checkShared(directory){
    const path=resolve(directory);
    const {inputs,callbacks,results}=JSON.parse(readFileSync(resolve(path,'expected.json'),'utf8'));
    assert.equal(inputs.length,128);
    assert.equal(results.length,inputs.length);
    assert.deepEqual(callbacks.map(c=>c.name),['Initialize','ScoreStep','PairStep','HashStep','HandleStep']);
    const {state:s,program,logs,tick}=play(path);
    assert.match(String(program[callbacks[1].id]),/\.shared\.pointer\(/);
    assert.match(String(program[callbacks[1].id]),/\.shared\.hash\(R\.boxes\.typeKey\(/);
    assert.match(String(program[callbacks[4].id]),/\.pointers\.load\(r\d+,null\)/);
    assert.match(String(program[callbacks[4].id]),/\.pointers\.store\(r\d+,null,/);
    let compared=0;
    for(const [i,value] of inputs.entries()){
        tick();
        for(const [j,c] of callbacks.entries()){
            if(!j&&i){assert.equal(results[i][j],null);continue}
            const actual=s.run(c.id,[value]);
            assert.equal(actual,results[i][j],c.name+' at frame '+i);
            compared++;
        }
    }
    assert.deepEqual(logs,[]);
    return {frames:inputs.length,compared};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    console.log(checkShared(process.argv[2]||'Playground/Builds/Captures/shared-storage'));
}
