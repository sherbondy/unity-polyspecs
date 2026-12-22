import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carouselGuide} from '../tools/release-summary.mjs';
import {verifyCarousel} from '../tools/carousel-measures.mjs';

const read=()=>JSON.parse(readFileSync('Validation/simulator/carousel.json'));
test('four card activations match Unity with every interval and observer present',()=>{
    const proof=read(),t=verifyCarousel(proof);
    assert.deepEqual([t.cards,t.samples,t.values],[4,26,702]);
    const doc=readFileSync('Manual/Projects.md','utf8');
    assert.equal(carouselGuide(doc,read),doc);
    assert.throws(()=>carouselGuide(doc+doc,read));
    for(const change of [
        p=>p.warningCount++,
        p=>p.signatureVerified=false,
        p=>p.checkpoints.push('Wheel measured'),
        p=>p.usage.entered=0,
        p=>p.comparison.player='Editor',
        p=>delete p.comparison.sources['Fixtures/carousel-inputs.json'],
        p=>p.comparison.simulator.pop(),
        p=>p.comparison.simulator[0][0]++,
        p=>p.comparison.simulator[8][2]++,
        p=>p.comparison.simulator[4][19]++,
        p=>{for(const k of ['simulator','reference'])p.comparison[k][23][5]++},
        p=>p.comparison.microseconds.pop(),
        p=>p.comparison.microseconds[18]=0,
        p=>p.comparison.microseconds[7]++,
        p=>p.comparison.result.fps+=1
    ]){
        const altered=read();
        change(altered);
        assert.throws(()=>verifyCarousel(altered));
    }
});
