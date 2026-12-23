import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {routes,readRoutes,compareRoutes,verifyRoutes} from '../tools/routes-measures.mjs';

function fixture(label){
    const {sample,agents}=routes[label];
    const raw=[agents,sample];
    for(let j=0;j<31;j++){
        raw.push(j?j*8:1);
        for(let agent=0;agent<agents;agent++)
            raw.push(agent+j*.04,0,0,4,0,0,1,1,0,0,0,.15,0,1,0,3,3);
    }
    const bytes=Buffer.alloc(raw.length*4);
    raw.forEach((f,i)=>bytes.writeFloatLE(f,4*i));
    const input=[];
    for(let i=0;i<240;i+=48)input.push('Routes intervals '+i+' '+JSON.stringify(Array(48).fill(23000)));
    for(let i=0;i<bytes.length;i+=384)input.push('Routes data '+i+' '+bytes.subarray(i,i+384).toString('base64'));
    input.push('Routes | '+label+' 240 frames');
    return {input,bytes,pair:Buffer.concat([bytes,readRoutes(input,label)])};
}

test('All nine routes compare every agent across all 31 samples',()=>{
    for(const [label,{agents}] of Object.entries(routes)){
        const {pair}=fixture(label);
        const m=compareRoutes(label,pair);
        assert.equal(m.count,31*agents);
        assert.equal(m.player.moving,30*agents);
        assert.equal(m.near,m.count);
        assert.equal(m.visits,m.count);
        assert.equal(m.p95,23);
        assert.equal(m.late,0);
        assert.deepEqual(m.player,m.simulator);
    }
});

test('Navigation reports relative timing, path state, goals and movement separately',()=>{
    const label='sculptpath',{bytes,pair}=fixture(label);
    const start=bytes.length+12;
    pair.writeFloatLE(.1,start);
    pair.writeFloatLE(3,start+4*3);
    pair.writeFloatLE(1,start+4*14);
    pair.writeFloatLE(9,start+4*15);
    pair.writeUInt32LE(55000,pair.length-4);
    const result=compareRoutes(label,pair);
    assert.equal(result.worstAgent,0);
    assert.equal(result.worstFrame,1);
    assert.equal(result.near,result.count-1);
    assert.equal(result.sameGoal,result.count-1);
    assert.equal(result.status,result.count);
    assert.equal(result.queries,result.count-1);
    assert.equal(result.counts,result.count-1);
    assert.equal(result.simulator.partial,1);
    assert.equal(result.late,1);
});

test('A destination change only ends the matching prefix for that agent',()=>{
    const label='gatewidth',{bytes,pair}=fixture(label);
    const stride=4*(1+17*2),base=bytes.length+12;
    // Change agent 1 at the third reading, return to the original goal,
    // then change agent 0 at the sixth reading. Keep both full trajectories.
    pair.writeFloatLE(3,base+stride*2+4*(17+3));
    pair.writeFloatLE(3,base+stride*5+4*3);
    pair.writeFloatLE(.05,base);
    pair.writeFloatLE(5,base+stride*3+4*17);
    const m=compareRoutes(label,pair);
    assert.equal(m.count,62);
    assert.equal(m.sameGoal,60);
    assert.equal(m.near,60);
    assert(m.worst>3);
    assert.deepEqual(m.beforeGoalChange,{count:7,near:6,worst:Math.fround(.05),
        first:[{agent:1,frame:16},{agent:0,frame:40}]});
});

test('Navigation receipts reject missing intervals, unknown worlds and nonfinite positions',()=>{
    const label='tilemaze',{input,pair}=fixture(label);
    for(const index of [0,4,5,input.length-1]){
        assert.throws(()=>readRoutes(input.filter((_,i)=>i!==index),label));
        assert.throws(()=>readRoutes([...input.slice(0,index),input[index],...input.slice(index)],label));
    }
    assert.throws(()=>compareRoutes('deckdrop',pair));
    const bytes=gzipSync(pair),proof={label,packageId:'dev.polyspecs.tests.'+label,mode:'Standalone',
        runner:'Lens Studio Simulator',unity:'6000.7.1f1',errors:0,packageBytes:1470000,
        checkpoints:['60 frames | 58 objects',input.at(-1)],usage:{entered:14},signatureVerified:true,
        comparison:{...compareRoutes(label,pair),captureSha256:createHash('sha256').update(bytes).digest('hex')}};
    assert.equal(verifyRoutes(proof,bytes).count,31);
    assert.throws(()=>verifyRoutes({...proof,signatureVerified:false},bytes));
    proof.comparison.late++;
    assert.throws(()=>verifyRoutes(proof,bytes));
    for(const [offset,x] of [[0,6],[4,5],[8,2],[12,NaN],[12+4*10,4],[12+4*15,-1]]){
        const bad=Buffer.from(pair);
        bad.writeFloatLE(x,offset);
        assert.throws(()=>compareRoutes(label,bad));
    }
});
