import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyBadge} from '../tools/badge.mjs';

test('The keyboard run binds each accepted value to the validator, lifecycle callbacks and assembly owner',()=>{
    const source=verifyBadge();
    function reject(mutate){
        const row=structuredClone(source);
        mutate(row,row.comparison,row.managed);
        assert.throws(()=>verifyBadge(row));
    }
    reject((_,c)=>c.fields[0][1].text[0]='Bypass');
    reject((_,c)=>c.fields[1][1].text[1]='126780');
    reject((_,c)=>c.fields[2][1].text[2]+='!');
    reject((_,c)=>c.result.ended--);
    reject((_,c)=>c.result.accepted--);
    reject((_,c)=>c.result.log+='duplicate');
    reject((_,c)=>c.hardware=true);
    reject((_,c)=>delete c.sources['Validation/Runtime/BadgeValidator.cs']);
    reject((_,c)=>c.entries[102][0]++);
    reject((_,c)=>c.play.skip++);
    reject((_,c)=>c.intervals--);
    reject((p,c,m)=>m.calls['TMP_InputField.Validate']--);
    reject((p,c,m)=>m.ids[1]=m.ids[0]);
    reject((p,c,m)=>m.entered++);
    reject((p,c,m)=>m.neighbors.length=0);
    reject((p,c,m)=>m.namespace.compiled--);
    reject(p=>p.signatureVerified=false);
});
