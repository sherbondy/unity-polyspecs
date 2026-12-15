// Common requirements for Unity comparison runs. Compiler diagnostics stay
// visible in the report. A runtime warning or an incomplete preview fails it.
import assert from 'node:assert/strict';

export function requireComparison(proof,label,application){
    assert.equal(proof.label,label);
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+application);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.mode,'Standalone');
    assert.equal(proof.signatureVerified,true);
    assert.equal(proof.errors,0);
    assert.equal(proof.warningCount,0);
    assert.match(proof.unity,/^\d+\.\d+\.\d+[abfp]\d+/);
    for(const k of ['objects','methods','scripts','packageBytes','nativeBytes','meshCount','textures','triangles'])
        assert(Number.isSafeInteger(proof[k])&&proof[k]>=0,'Invalid '+k);
    assert(proof.objects&&proof.methods&&proof.scripts);
    assert(proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    for(const h of [proof.scriptSha256,proof.packageSha256]){
        assert.match(h,/^[a-f0-9]{64}$/);
        assert(new Set(h).size>1);
    }
    assert.notEqual(proof.scriptSha256,proof.packageSha256);
    assert(proof.diagnostics.every(d=>/^PS\d{3}$/.test(d)));
    // The host counts resident mesh variants (UV, tangent, skin). The
    // build counts stored meshes. They need not agree in either direction.
    const ready=proof.checkpoints.map(x=>/ready \| (\d+) objects \| (\d+) meshes \| (\d+) methods \| (NDK|portable)\b/.exec(x)).filter(Boolean);
    assert.equal(ready.length,1,'Missing or repeated initialization');
    const [,objects,cached,methods,backend]=ready[0];
    assert.equal(+objects,proof.objects);
    assert.equal(+methods,proof.methods);
    assert(Number.isSafeInteger(+cached)&&(!Number(cached)||proof.meshCount>0));
    assert.equal(backend,proof.nativeBytes?'NDK':'portable');
    assert.equal(proof.checkpoints.filter(x=>/^60 frames \| \d+ objects$/.test(x)).length,1,'Incomplete frame run');
    assert(!proof.checkpoints.some(x=>/FAULT|FAIL|Exception/.test(x)));
    return proof;
}
