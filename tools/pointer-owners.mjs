import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Each row is one call through Unity's EventSystem, in dispatch order.
// Compare both engines at every callback, including during cleanup.
export const {verify:verifyPointerOwners,capture:capturePointerOwners}=componentEvidence({
    name:'PointerOwners',id:'pointerowners',test:'DragAndRelease',count:697,checks:41,tolerance:0,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const values of [reference,actual]){
            const rows=Array.from({length:41},(_,i)=>values.slice(i*17,i*17+17));
            const path=touch=>rows.filter(e=>e[2]===touch).map(e=>e[0]);
            assert.deepEqual(path(1),[1,2,3,4,5,5,6,7,9,10]);
            assert.deepEqual(path(2),[1,2,3,6,7,10]);
            assert.deepEqual(path(3),[1,2,3,10,1,4,5,6,8,9,10]);
            assert.deepEqual(path(4),[1,2,3,10,4,5,6,9]);
            assert.deepEqual(path(5),[1,2,3,6,7,10]);
            // The second control is clicked while the first still owns a drag.
            assert.deepEqual(rows.slice(7,12).map(e=>e[2]),[1,2,2,2,1]);
            for(const row of rows){
                const [code,target,id,type,button,dragging,eligible,clicks,enter,press,raw,drag,click,current,start]=row;
                const origin=id===1||id===3?1:2;
                assert(row.every(Number.isInteger));
                assert(row.slice(8).every(x=>x>=0&&x<=2));
                const finished=code>=6&&code<=9||code===10&&press===0;
                assert.equal(clicks,+([1,2,5].includes(id)&&finished));
                assert.equal(row[16],id===2?2:1,'Toolkit id must follow the contact slot');
                assert.equal(type,2);
                assert.equal(button,0);
                assert.equal(target,id===3&&[1,8,10].includes(code)?enter:origin);
                assert.equal(press,raw);
                if(code===2)assert.deepEqual([press,drag,eligible,clicks,start],[0,0,1,0,target]);
                if(code===3)assert.deepEqual([press,drag,click],[origin,origin,origin]);
                if(code===5)assert.deepEqual([dragging,drag,press],[1,origin,origin]);
                if(code===7)assert.deepEqual([eligible,clicks,current,click,press],[1,1,origin,origin,origin]);
                if(code===8)assert.deepEqual([dragging,press,drag,target,current,clicks],[1,1,1,2,2,0]);
                if(code===9)assert.deepEqual([press,dragging,eligible,drag],[0,1,0,origin]);
            }
        }
    }
});
