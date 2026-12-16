import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyPhases,capture:capturePhases}=componentEvidence({
    name:'Phases',id:'phases',test:'FrameScheduling',count:300,checks:100,tolerance:0,captureClock:true,
    validate(expected,actual,proof){
        const [time,fixed]=proof.comparison.clock;
        assert(fixed>=0&&time>=fixed&&time<fixed+.021);
        const events=Array.from({length:100},(_,i)=>expected.slice(3*i,3*i+3));
        const byCode=key=>events.filter(e=>e[1]===key);
        assert.equal(byCode(3).length,25);
        assert.equal(byCode(4).length,25);
        assert.equal(byCode(5).length,25);
        assert(byCode(3).every(e=>e[2]===1));
        assert.deepEqual(byCode(10).map(e=>e[0]),[0,5,11,17]);
        assert.equal(byCode(15).length,0);
        assert.equal(byCode(16).length,1);
        assert.deepEqual(byCode(19),[[0,19,0]]);
        assert.deepEqual(byCode(20),[[2,20,1]]);
        assert.deepEqual(byCode(21),[[1,21,0]]);
        assert.deepEqual(byCode(32),[[2,32,1]]);
    }
});
