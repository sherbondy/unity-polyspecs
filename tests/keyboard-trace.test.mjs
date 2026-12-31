import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keyboardTrace,keyboardSteps} from '../docs/keyboard-trace.mjs';

const capture=()=>JSON.parse(readFileSync('Validation/simulator/palmtop.json','utf8'));

test('keyboard walkthrough reads every change, including the rollback and the settled counters',()=>{
    const [accept,cancel]=keyboardSteps(capture());
    assert.deepEqual(accept,{lengths:[5,6,7,8],value:'Lunación',canceled:false,totals:[4,1,1]});
    assert.deepEqual(cancel,{lengths:[9,10,11,12,8],value:'Lunación',canceled:true,totals:[9,2,1]});
    const html=keyboardTrace();
    assert.match(html,/36 (?:of 36 )?measurements/);
    assert.match(html,/\/reports\/palmtop\.json/);
    assert.match(html,/onValueChanged/);
    assert.match(html,/onEndEdit/);
    assert.match(html,/onSubmit/);
    assert.equal((html.match(/type="radio"/g)||[]).length,2);
    assert.equal((html.match(/ checked/g)||[]).length,1);
});

test('keyboard walkthrough requires the Android player path and matching signed evidence',()=>{
    for(const mutate of [
        r=>{r.palmtop.targets.scriptTarget='Active';},
        r=>{r.signatureVerified=false;},
        r=>{r.palmtop.desktop=r.palmtop.desktop.slice(4);},
        r=>{const bytes=Buffer.from(r.palmtop.lens,'base64');bytes.writeFloatLE(2,bytes.length-4);r.palmtop.lens=bytes.toString('base64');}
    ]){
        const record=capture();
        mutate(record);
        assert.throws(()=>keyboardSteps(record));
    }
});
