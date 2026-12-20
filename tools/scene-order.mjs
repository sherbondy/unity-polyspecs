// Validate the ordinary saved-scene export and retain all three Editor
// controls. A matching player run never overwrites Editor-only mismatches.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';

const solvers=['native','script','lensNative','lensScript'];
const modes=['bundle','order','plain'];
function summary(rows,key){
    const bad=rows.filter(r=>!r[key].pass).map(r=>r.name);
    return {passed:rows.length-bad.length,misses:bad,
        samples:rows.reduce((n,r)=>n+r[key].samples,0),
        within:rows.reduce((n,r)=>n+r[key].within,0),
        maxMm:Math.max(...rows.map(r=>r[key].maxMm)),
        maxDegrees:Math.max(...rows.map(r=>r[key].maxDegrees))};
}

export function verifySceneOrder(m,player,proofs){
    for(const key of ['project','pin','unity','scenes','bodies','dynamic','joints','colliders',
        'ranked','runs','stepSeconds','steps','checkpoints','units','toleranceMm','toleranceDegrees',
        'referenceSha256','editorSha256'])assert.deepEqual(m[key],player[key],key);
    assert.equal(m.scenes,54);
    assert.equal(m.ranked,1134);
    assert.equal(m.runs,5);
    assert.equal(m.stable,54);
    assert.equal(m.toleranceMm,10);
    assert.equal(m.toleranceDegrees,1);
    assert.match(m.exportsSha256,/^[a-f0-9]{64}$/);
    assert.notEqual(m.exportsSha256,player.exportsSha256);
    assert.deepEqual(m.results.map(r=>[r.name,r.dynamic]),player.results.map(r=>[r.name,r.dynamic]));
    assert.deepEqual(Object.keys(m.controls).sort(),modes);
    const keys=[...modes,'native','script'];
    assert.deepEqual(Object.keys(m.seriesSha256).sort(),keys.sort());
    for(const k of keys)assert.match(m.seriesSha256[k],/^[a-f0-9]{64}$/);
    const observer=readFileSync('Validation/Interop/BodyTrace.js','utf8').trim();
    const hash=createHash('sha256').update(observer).digest('hex');
    for(const key of ['native','script']){
        const proof=proofs[key];
        requireComparison(proof,'bodies-'+key,'bodies'+key,'Geometry2D');
        assert.equal(proof.unity,m.unity);
        assert.equal(proof.comparison.observerSha256,hash);
        assert.equal(proof.comparison.samplesSha256,m.seriesSha256[key]);
    }
    for(const mode of modes){
        const entries=m.results.map(r=>{
            assert.deepEqual(Object.keys(r.controls).sort(),modes);
            const c=r.controls[mode];
            assert.equal(typeof c.stable,'boolean');
            for(const k of solvers){
                const t=c[k];
                assert.equal(t.samples,r.dynamic*m.checkpoints.length*m.runs);
                assert(Number.isInteger(t.within)&&t.within>=0&&t.within<=t.samples);
                assert(Number.isFinite(t.maxMm)&&t.maxMm>=0&&Number.isFinite(t.maxDegrees)&&t.maxDegrees>=0);
                assert.equal(t.pass,t.samples===t.within);
                assert.equal(t.pass,t.maxMm<=10&&t.maxDegrees<=1);
            }
            return {name:r.name,...c};
        });
        const unstable=entries.filter(r=>!r.stable).map(r=>r.name);
        const expected={stable:entries.length-unstable.length,unstable};
        for(const k of solvers){
            const s=expected[k]=summary(entries,k);
            assert.equal(s.samples,19305);
            if(mode!=='plain')assert.equal(s.within,s.samples);
        }
        if(mode!=='plain')assert.equal(unstable.length,0);
        assert.deepEqual(m.controls[mode],expected);
    }
    return m.controls;
}
