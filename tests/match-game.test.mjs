import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareGems,readMatch,verifyMatch} from '../tools/match-measures.mjs';

const cases={matchmoves:[646,78,7771,4,10200,0,'win'],matchglass:[694,88,8740,9,6000,0,'win'],
    matchtouch:[925,118,11733,10,5600,10,'loss']};
const load=id=>JSON.parse(readFileSync('Validation/simulator/'+id+'.json','utf8'));
test('Match-3 records the original score and glass games plus a round of hand swipes',()=>{
    for(const [key,want] of Object.entries(cases)){
        const p=load(key);
        const {frames,records,draws,moves,score,glass,result,active,fading,timing}=verifyMatch(p);
        assert.deepEqual([frames,records,draws,moves,score,glass,result],want);
        assert(active>fading&&fading>0);
        assert.equal(timing.intervals,frames);
    }
});
test('A late failure, altered board, visual change or truncated replay fails the comparison',()=>{
    for(const change of [
        p=>p.errors++,p=>p.warningCount++,p=>p.signatureVerified=false,
        p=>p.checkpoints.pop(),p=>p.packageId+='x',p=>p.comparison.project.scripts++,
        p=>p.comparison.sources['Runtime/MatchRead.cs']='',
        p=>p.comparison.simulator.pop(),p=>p.comparison.microseconds.pop(),
        p=>p.comparison.reference[0][0][1]='2',p=>p.comparison.simulator[9][0][5]='9x',
        p=>p.comparison.simulator[10][1]='x',p=>p.comparison.simulator[10][3]='x',
        p=>p.comparison.simulator[2][2][1]+=.002,p=>p.comparison.simulator.at(-1)[0][8]='WIN',
        p=>p.comparison.simulator[1][4]++,p=>p.comparison.simulator[1][5]++,
        p=>p.comparison.residuals[1][2]=.01,p=>p.comparison.residuals[2][1]=NaN,
        p=>p.comparison.residuals[1][0]=-1,p=>p.comparison.residuals.pop()
    ]){
        const p=load('matchtouch');
        change(p);assert.throws(()=>verifyMatch(p),String(change));
    }
});
test('Every overlapping sprite must have an independent counterpart',()=>{
    const a=[4,1,5,2,1.3,1.3,.4],b=[4,1,5.000016,2,1.3,1.3,.4];
    const c=[4,1,5.000008,2,1.3,1.3,.4];
    assert(compareGems([a,b],[c,a])[0]<1e-5);
    assert.throws(()=>compareGems([a,b],[a,a]));
    for(let i=0;i<7;i++){
        const moved=a.slice();moved[i]+=.0001;
        assert.throws(()=>compareGems([a],[moved]));
    }
});
test('Reassembly checks pose identities, byte ranges, size and continuity',()=>{
    const pose=Buffer.alloc(9);
    pose[0]=3;pose.writeFloatLE(2,1);pose.writeFloatLE(5,5);
    const header='16|0|10|0|0|10|0|score=10000|-|1|'+'.'.repeat(100)+'|0|0|0|0|0|'+'A'.repeat(100)+'|';
    const line='Gems 16 data 0 '+pose.toString('base64');
    const check=(rows,length=9)=>readMatch([header+pose.toString('base64')],[header+length],rows);
    check([line]);
    assert.throws(()=>check([]));
    assert.throws(()=>check([line,line]));
    assert.throws(()=>check([line],8));
    assert.throws(()=>check([line.replace('16','15')]));
    const bad=Buffer.from(pose);
    bad.writeFloatLE(NaN,1);
    assert.throws(()=>check(['Gems 16 data 0 '+bad.toString('base64')]));
});
