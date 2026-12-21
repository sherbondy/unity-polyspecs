// Common requirements for Unity comparison runs. Compiler diagnostics stay
// visible in the report. A runtime warning or an incomplete preview fails it.
import assert from 'node:assert/strict';

// A short display name can recur in an unrelated suite. Do not let
// an export for that client overwrite a different experiment's evidence.
export function verifyReceiptTarget(previous,proof){
    assert.equal(previous.label,proof.label);
    assert.equal(previous.packageId,proof.packageId,'Choose a new label for this Lens package');
    const client=p=>Object.keys(p.comparison?.sources||{}).find(path=>/^Runtime\/[^/]+Trial\.cs$/.test(path));
    assert.equal(client(previous),client(proof),'Choose a new label for this validation client');
}

export function requireComparison(proof,label,application,entry='MonoBehaviour'){
    return requireSimulation(proof,label,'dev.polyspecs.tests.'+application,entry);
}

export function requireSimulation(proof,label,packageId,entry='MonoBehaviour'){
    assert.equal(proof.label,label);
    assert.equal(proof.packageId,packageId);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.mode,'Standalone');
    assert.equal(proof.signatureVerified,true);
    assert.equal(proof.errors,0);
    assert.equal(proof.warningCount,0);
    assert.match(proof.unity,/^\d+\.\d+\.\d+[abfp]\d+/);
    for(const k of ['objects','methods','scripts','packageBytes','nativeBytes','meshCount','textures','triangles'])
        assert(Number.isSafeInteger(proof[k])&&proof[k]>=0,'Invalid '+k);
    assert(proof.objects);
    if(entry==='Geometry2D'){
        // The two ordered level sets run only the physics world. They may
        // never serve as evidence of a managed script or visual test.
        const m=proof.comparison;
        assert(['script','native'].includes(m.kind));
        assert.equal(proof.label,'bodies-'+m.kind);
        assert.equal(proof.packageId,'dev.polyspecs.tests.bodies'+m.kind);
        assert.equal(!!proof.nativeBytes,m.kind==='native');
        for(const k of ['scripts','methods','meshCount','textures','triangles'])assert.equal(proof[k],0);
        assert.deepEqual([m.scenes,m.ranked,m.steps],[54,1134,5400]);
        assert.match(m.samplesSha256,/^[a-f0-9]{64}$/);
        assert.match(m.observerSha256,/^[a-f0-9]{64}$/);
        assert.equal(proof.checkpoints.filter(x=>x==='Bodies | 54 scenes, 5400 steps PASS').length,1);
    }else if(entry==='TileBase'){
        // A TileBase has managed callbacks without a scene MonoBehaviour.
        assert.equal(proof.label,'cascade');
        assert.equal(proof.packageId,'dev.polyspecs.tests.cascade');
        assert.equal(proof.scripts,0);
        assert.equal(proof.methods,4);
        assert.equal(proof.usage.entered,proof.methods);
        for(const method of ['GetTileData','GetTileAnimationData'])
            assert(proof.comparison.entered.some(name=>name.startsWith('UnityEngine.Tilemaps.AnimatedTile::'+method+'(')));
    }else if(entry==='ScriptableRendererFeature'){
        assert(proof.methods);
        // Standalone renderer tests have no scene MonoBehaviours. Retain
        // their actual managed render entry points and linked method IDs.
        assert.equal(proof.scripts,0);
        const slots=proof.comparison.renderer;
        assert.deepEqual(Object.keys(slots),['Create','AddRenderPasses','RecordRenderGraph']);
        const ids=Object.values(slots);
        assert.equal(new Set(ids).size,ids.length);
        assert(ids.every(i=>Number.isSafeInteger(i)&&i>=0&&i<proof.methods));
    }else{
        assert.equal(entry,'MonoBehaviour');
        assert(proof.methods&&proof.scripts);
    }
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
