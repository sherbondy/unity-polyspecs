import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyTimers,capture:captureTimers}=componentEvidence({
    name:'Timers',id:'timers',test:'RepeatCalls',count:476,checks:119,tolerance:0,captureClock:true,
    validate(expected,actual,proof){
        const [time,fixed]=proof.comparison.clock;
        assert(fixed>=0&&time>=fixed&&time<fixed+.021);
        const events=Array.from({length:119},(_,i)=>expected.slice(4*i,4*i+4));
        const byCode=key=>events.filter(e=>e[0]===key);
        assert.deepEqual(Array.from({length:8},(_,k)=>byCode(k).length),[24,15,10,6,10,30,18,6]);
        assert(events.every(([k,frame,phase,invoking])=>frame>=0&&frame<115&&
            (phase===0||phase===1)&&invoking===1));
        assert(events.some((v,i)=>i>0&&v[1]===events[i-1][1]));
        assert(byCode(0).some((v,i)=>i&&v[1]===byCode(0)[i-1][1]));
        assert(byCode(7)[0][1]===4);
    }
});
