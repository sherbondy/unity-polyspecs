import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verifyReel} from '../tools/reel-evidence.mjs';

test('VideoPlayer shares its asset, seeks independently and sends the second clip to camera and audio',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/reel.json'));
    assert.equal(verifyReel(proof),0);
    const rejects=change=>{
        const copy=structuredClone(proof);
        change(copy);
        assert.throws(()=>verifyReel(copy));
    };
    rejects(p=>p.checkpoints=p.checkpoints.filter(c=>!c.startsWith('Reel native')));
    rejects(p=>delete p.comparison.sources['Runtime/ReelTrial.cs']);
    rejects(p=>p.comparison.checks--);
    rejects(p=>p.warningCount=1);
    for(const index of [19,47,72,78,82,89,119]){
        rejects(p=>{
            // A matching pair of invalid readings must also fail.
            const bytes=Buffer.from(p.comparison.reference,'base64');
            bytes.writeFloatLE(0,index*4);
            p.comparison.reference=p.comparison.simulator=bytes.toString('base64');
        });
    }
});
