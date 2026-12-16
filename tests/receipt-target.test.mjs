import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyReceiptTarget} from '../tools/simulator-receipt.mjs';

test('a repeated display name cannot replace an unrelated Simulator comparison',()=>{
    const old={label:'views',packageId:'dev.polyspecs.tests.views'};
    const probe=client=>({...old,comparison:{sources:{['Runtime/'+client+'Trial.cs']:'abc'}}});
    verifyReceiptTarget(old,{...old});
    verifyReceiptTarget(probe('Views'),probe('Views'));
    assert.throws(()=>verifyReceiptTarget(old,probe('Views')));
    assert.throws(()=>verifyReceiptTarget(probe('Views'),old));
    assert.throws(()=>verifyReceiptTarget(probe('Views'),probe('Other')));
    assert.throws(()=>verifyReceiptTarget(old,{...old,packageId:'different'}));
});
