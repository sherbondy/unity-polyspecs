import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {play} from './runtime.mjs';

// Use the compiled methods from the same Unity run as the references.
// The script loader executes them in the normal isolated test context.
export function checkFlow(directory){
    const path=resolve(directory);
    const {inputs,calls}=JSON.parse(readFileSync(resolve(path,'expected.json'),'utf8'));
    assert.equal(inputs.length,176);
    assert.deepEqual(calls.map(c=>c.name),['Paths','Cycles','MultipleEntries','Switches','Address','Lists',
        'Handles','Ends','Mutations','Filtered','Addresses','Limits','Walk','ListIdentity','ListResults','Buckets','PairCollection','SetOperations','SetEquality','Copies','ListRanges','Predicates','MoveDuringSearch','Links']);
    const {state,program,logs,tick}=play(path);
    const source=name=>String(program[calls.find(c=>c.name===name).id]);
    assert.match(source('Paths'),/:for\(;;\)\{/);
    assert.match(source('Lists'),/:for\(;;\)\{/);
    assert.match(source('Switches'),/switch\(p\)/);
    assert.match(source('Filtered'),/polyExceptionFilters/);
    assert.match(source('ListIdentity'),/\.boxes\.list\(/);
    assert.match(source('ListIdentity'),/\.collections\.listElement\(/);
    let compared=0;
    for(const {name,id,values} of calls){
        assert.equal(values.length,inputs.length);
        for(const [i,row] of inputs.entries()){
            tick();
            const actual=state.run(id,row.slice());
            assert.equal(actual,values[i],name+'('+row.join(', ')+')');
            compared++;
        }
    }
    assert.deepEqual(logs,[]);
    return {methods:calls.length,inputs:inputs.length,compared};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    console.log(checkFlow(process.argv[2]||'Playground/Builds/Captures/control-flow'));
}
