import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyCamera} from '../tools/camera-evidence.mjs';

const proof=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
for(const [name,frames,pixels,limit] of [
    ['viewstudio',0,0,0],
    ['renderrequests',3,6,2],['renderstamp',8,9,2],
    ['renderlist',3,9,2],['vertexroom',4,9,2],
    ['colorgamma',17,72,6],['colorlinear',17,72,6],['colorhdr',17,72,6],
    ['lensoptics',10,96,4]
]){
    test('Simulator matches Unity camera evidence for '+name,()=>{
        const p=proof(name),{channels,peak}=verifyCamera(p,name);
        assert.equal(p.comparison.rows.length,frames);
        assert.equal(channels,frames*pixels*3);
        assert(peak<=limit);
    });
}
test('the render checks reject changed source, repeated stages, missing inputs, swapped profiles and incorrect scores',()=>{
    function rejects(name,mutate){
        const p=proof(name);
        mutate(p.comparison,p);
        assert.throws(()=>verifyCamera(p,name),{name:'AssertionError'});
    }
    rejects('renderlist',c=>c.sources['Runtime/RenderListFeature.cs']='0'.repeat(64));
    rejects('renderstamp',c=>c.shadowInputs.lens=2);
    rejects('vertexroom',c=>c.rows[1]=c.rows[0]);
    rejects('renderrequests',c=>c.rows.pop());
    rejects('colorhdr',c=>c.reference.grading='LowDynamicRange');
    rejects('colorgamma',c=>c.rows[1]=c.rows[0]);
    rejects('colorlinear',c=>c.scores[1].sum++);
    rejects('lensoptics',c=>c.rows[1][0]=(c.rows[1][0]+64)%256);
    rejects('viewstudio',(c,p)=>p.checkpoints.splice(0));
});
