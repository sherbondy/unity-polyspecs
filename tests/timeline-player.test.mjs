import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync,gzipSync} from 'node:zlib';
import {verifyCutscene,compareCutscene,cutsceneViewerData} from '../tools/cutscene-measures.mjs';

const proof=JSON.parse(readFileSync('Validation/simulator/cutscene.json'));
const file=readFileSync('Validation/cutscene.bin.gz');
const stride=91*4,n=660,size=n*stride;

test('Timeline inspection reproduces every pose peak and the recorded frame intervals',()=>{
    const view=cutsceneViewerData(proof,file);
    assert.equal(view.frames,n);
    assert.equal(view.series.length,12);
    assert.equal(view.source,proof.comparison.captureSha256);
    for(const {label,frames} of view.series){
        const stats=proof.comparison.poses[label];
        assert.equal(frames.length,n);
        assert.equal(Math.max(...frames.map(r=>r[6])),stats.distance*1000);
        assert.equal(Math.max(...frames.map(r=>r[7])),stats.degrees);
    }
    const i=view.series.findIndex(q=>q.label==='Can');
    assert(i>=0);
    assert.equal(view.clock.filter(x=>x[2]>>i&1).length,proof.comparison.poses.Can.visible);
    assert.equal(view.clock.findIndex(x=>x[3]===1)+1,418);
    assert.equal(view.clock.findIndex(x=>x[4]!==1)+1,601);
    assert.equal(view.clock.filter(x=>x[8]>1000/30).length,proof.comparison.late);
    assert.equal(view.clock.length,n);
});

test('A complete signed sequence still fails if a clock, callback, activation or one world pose diverges',()=>{
    const raw=gunzipSync(file),index=size+stride*470;
    function altered(mutate){
        const copy=Buffer.from(raw);
        mutate(copy);
        const bytes=gzipSync(copy);
        const result=compareCutscene(copy);
        const comparison={...proof.comparison,...result,
            captureSha256:createHash('sha256').update(bytes).digest('hex')};
        return ()=>verifyCutscene({...proof,comparison},bytes);
    }
    assert.doesNotThrow(altered(()=>{}));
    for(const offset of [4,5,6,7,11]){
        assert.throws(altered(buf=>{
            const p=index+offset*4;
            // Swap two components with a sign flip to preserve quaternion
            // length, or perturb an independent clock, signal or position.
            if(offset===11){
                const q=buf.readFloatLE(p),r=buf.readFloatLE(p+8);
                buf.writeFloatLE(-r,p);
                buf.writeFloatLE(q,p+8);
            }else buf.writeFloatLE(buf.readFloatLE(p)+.025,p);
        }));
    }
    assert.throws(altered(buf=>buf.writeInt32LE(buf.readInt32LE(index+4)^1,index+4)));
    assert.throws(altered(buf=>buf.writeInt32LE(0,index+12)));
    assert.throws(()=>verifyCutscene(proof,file.subarray(0,file.length-1)));
});
