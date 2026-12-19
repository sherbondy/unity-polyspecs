import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// One symbol between two Latin characters. The final label reuses the
// first atlas entry after three different supplementary characters.
export const {verify:verifyLetterCase,capture:captureLetterCase}=componentEvidence({
    name:'LetterCase',id:'lettercase',test:'DynamicFontSelection',count:240,checks:20,tolerance:.002,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        const codes=[0x1f60a,0x1f30d,0x1f44b,0x1f3ae,0x1f60a];
        for(const data of [reference,actual]){
            for(let i=0;i<5;i++){
                const row=data.slice(i*48,(i+1)*48);
                assert.deepEqual(row.slice(0,4),[3,2,8,4]);
                assert(row[4]>0&&row[5]>0);
                for(let j=0;j<3;j++){
                    const o=6+j*14;
                    assert.equal(row[o],[65+i%4,codes[i],[86,87,88,90,86][i]][j]);
                    assert(Number.isInteger(row[o+1])&&row[o+1]>0);
                    assert.deepEqual(row.slice(o+2,o+5),[1,+(j===1),j===2?4:0]);
                    assert(row[o+9]>row[o+7]&&row[o+10]>row[o+8]);
                    assert(row[o+11]>row[o+12]);
                }
            }
            assert.deepEqual(data.slice(0,48),data.slice(-48));
        }
    }
});
