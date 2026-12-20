import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifySamples} from '../tools/player-measures.mjs';
import {verifyWarriors} from '../tools/warrior-measures.mjs';
import {readTrace} from '../tools/trace-blocks.mjs';

const receipt=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
function rejects(proof,verify,mutations){
    for(const modify of mutations){
        const p=structuredClone(proof);
        modify(p.comparison,p);
        assert.throws(()=>verify(p),String(modify));
    }
}

test('lossless little-endian samples across Simulator log messages',()=>{
    const chunk=(start,n=384)=>'Mesh data '+start+' '+Buffer.alloc(n,start&255).toString('base64');
    const a=chunk(0),b=chunk(384),c=chunk(768,4);
    const bytes=readTrace(['Mesh starts',a,'60 frames',b,c,'Mesh ends'],'Mesh',772);
    assert.equal(bytes.length,772);
    assert.deepEqual([...bytes.slice(382,386)],[0,0,128,128]);
    for(const messages of [[a,b],[a,b,c,c],[b,a,c],[chunk(0,380),chunk(380),chunk(764,8)],
        [a,a,c],[a,b,c+'='],[a,b,c.replace('768','0768')],[a,b,c.slice(0,-1)],[a,b,c.replace('768','769')]])
        assert.throws(()=>readTrace(messages,'Mesh',772));
    for(const n of [-1,0,NaN,Infinity,17*1024*1024])assert.throws(()=>readTrace([],'Mesh',n));
});

test('skinned, detached and re-bound meshes agree with an independent macOS player',()=>{
    const p=receipt('deformation');
    const {checks,count,peak}=verifySamples(p);
    assert.deepEqual([checks,count],[221,5390]);
    assert(peak<=5e-5);
    function set(q,key,i,x){
        const b=Buffer.from(q[key],'base64');
        b.writeFloatLE(x,i*4);
        q[key]=b.toString('base64');
    }
    rejects(p,verifySamples,[
        q=>q.sources={},q=>q.player='Editor',q=>q.count--,q=>q.reference=q.reference.substring(4),
        q=>set(q,'simulator',5390-1,Infinity),q=>set(q,'simulator',134,25),
        q=>{for(const key of ['simulator','reference'])set(q,key,296+82,0)},
        q=>{for(const key of ['simulator','reference'])set(q,key,296+235*7,49)}
    ]);
});

test('original optimized character, input display, animation and pause loop match the player',()=>{
    const p=receipt('warriors');
    const q=verifyWarriors(p);
    assert.deepEqual([q.matched,q.labelsMatched,q.poses,q.withinMillimetre],[144,144,25,83050]);
    assert(Number.isFinite(q.p95)&&q.p95>0&&Number.isFinite(q.fps)&&q.fps>0);
    rejects(p,verifyWarriors,[
        (r,s)=>s.signatureVerified=false,(r,s)=>s.errors++,(r,s)=>s.warningCount++,
        (r,s)=>s.usage.entered=0,(r,s)=>s.packageId+='.view',r=>r.commit='',
        r=>r.limits.metres=1,r=>r.sources={},r=>r.publicBones++,r=>r.optimized=false,
        r=>r.pose=r.simulator,r=>r.microseconds.pop(),r=>r.microseconds[10]=0,
        r=>r.result.fps++,r=>r.rows[11].frame++,r=>r.rows[0].skin.count--,
        r=>r.rows[4].skin=r.rows[0].skin,r=>r.rows[11].skin.peak=.02,
        r=>r.rows[1].menu=false,r=>r.rows[75].player+=1,r=>r.rows[12].tint=.5,
        r=>r.rows[47].badge=NaN,r=>r.rows[0].labels=false,r=>r.rows[1].handAngle+=5
    ]);
});
