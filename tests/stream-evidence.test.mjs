import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMusic} from '../tools/music-trials.mjs';
import {verifyPairs} from '../tools/sample-pairs.mjs';

const data=file=>JSON.parse(readFileSync(new URL('../Validation/'+file+'.json',import.meta.url)));
function signed(name,checkpoint){
    const r=data('simulator/'+name);
    assert.equal(r.label,name);
    assert.equal(r.runner,'Lens Studio Simulator');
    assert.equal(r.mode,'Standalone');
    assert(r.signatureVerified&&r.packageBytes>0&&r.packageBytes<=25000000&&r.nativeBytes>0);
    assert.match(r.packageSha256,/^[a-f0-9]{64}$/);
    assert.match(r.scriptSha256,/^[a-f0-9]{64}$/);
    assert.equal(r.errors,0);
    assert.equal(r.warningCount,0);
    assert(r.checkpoints.some(c=>c.startsWith('60 frames |')));
    assert(r.checkpoints.includes(checkpoint));
    return r;
}

test('Automatic audio fitting retries only after an actual oversized package',()=>{
    const runs=data('music');
    verifyMusic(runs);
    for(const change of [
        r=>r[0].metadata.stereo=0,r=>r[1].attempts.shift(),
        r=>r[1].attempts[0].bytes=2999999,r=>r[1].attempts[1].bytes++,
        r=>r[2].metadata.rate=48000,r=>r[3].metadata.pcm=0,
        r=>r[1].packageSha256=r[2].packageSha256,r=>r.splice(1,1)
    ]){
        const rows=structuredClone(runs);
        change(rows);
        assert.throws(()=>verifyMusic(rows));
    }
});

test('Launch and replay audio includes the original XR clips and strips empty rig modules',()=>{
    const records=data('sample-pairs');
    assert.deepEqual(verifyPairs(records),['harvest-walk']);
    for(const change of [
        a=>a.ui.clips=0,a=>a.hands.vorbis=0,a=>a.start.streams=true,
        a=>a.keys.pcm=0,a=>a.gestures.streams=true,a=>a.visualizer.bytes=100,
        a=>a.gem.content='',a=>a.farm.rate=0
    ]){
        const copy=structuredClone(records);
        change(Object.fromEntries(copy.map(({key,audio})=>[key,audio])));
        assert.throws(()=>verifyPairs(copy));
    }
});

test('The Simulator exercises writable, downloaded and generated audio with source and mix taps',()=>{
    for(const [id,expected] of [
        ['audio-download','Audio download | 16 local requests, 4 rates, 200 checks, stereo, wrap, pan and streaming PASS'],
        ['sample-data','Sample data | 171 checks, 269 float values, 7 simultaneous voices, stream, pan, pause, edit, reverse and release PASS'],
        ['audio-meter','Audio analysis | 43 checks, two frequencies, six FFT windows, stereo source and listener PASS'],
        ['echo','Echo Keys | 3 rounds, 12 answers, retry, replay, spectrum, ray and poke reset PASS']
    ]){
        const r=signed(id,expected);
        assert(r.nativeBytes>=190000&&r.methods>0);
    }
});

test('The player profile compares every captured collection and Unicode result with Unity',()=>{
    const r=signed('lexical','Lexical | 7201 checks, 19456 values, sorted collections, culture, string search and hash sets PASS');
    assert.equal(r.objects,5);
    assert(r.usage.entered>600&&r.usage.reached>300);
});

test('The same step and pair identities reach the last static actor in both signed physics configurations',()=>{
    const results=['physx','compact'].map(key=>{
        const r=signed('lanes-'+key,'Lanes | 4608 gates, 128 bodies, 1536 trigger callbacks PASS');
        assert.equal(r.packageId,'dev.polyspecs.tests.lanes.'+key);
        assert.equal(r.objects,4738);
        assert.equal(r.methods,4);
        assert.equal(r.usage.entered,r.methods);
        assert.equal(r.checkpoints.some(c=>c.includes('PhysX')),key==='physx');
        return r;
    });
    assert(results[0].nativeBytes>results[1].nativeBytes);
});
