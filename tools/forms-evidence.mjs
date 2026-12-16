import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Forms',id:'forms',test:'CreateAndEdit',checks:50,count:588,tolerance:0,
    validate(q,actual,proof){
        assert(proof.diagnostics.includes('PS334'));
        assert(proof.diagnostics.includes('PS336'));
        const texts=['Abc','Green','-258','1.340','a2Z9',"Ann-Marie O'neil",'ab@cd.e!','a1C','1239','16'];
        let offset=0;
        for(const [i,text] of texts.entries()){
            assert.equal(q[offset],i);
            offset+=8;
            const read=()=>{const n=q[offset++],s=String.fromCharCode(...q.slice(offset,offset+n));offset+=n;return s};
            assert.equal(read(),text);
            assert.equal(read(),i<7?text:'*'.repeat(text.length));
            assert.equal(q[offset+4],i+1);
            offset+=7;
        }
        assert.equal(offset,278);
        assert.deepEqual(q.slice(278,286),[9,0,0,2,7,1,0,0]);
        assert.deepEqual(q.slice(311,319),[3,42,42,121,3,42,42,121]);
        assert.deepEqual(q.slice(474,480),[5,79,114,98,88,116]);
        assert.deepEqual(q.slice(527,533),[5,79,114,98,105,116]);
        assert.deepEqual(q.slice(545,548),[0,5,1]);
        assert.deepEqual(q.slice(-11),[3,75,10,90,1,90,0,0,0,0,23]);
    }
});
export const captureForms=evidence.capture,verifyForms=evidence.verify;
