// The same three controls have a Unity 6.2 recording and a separate
// Unity 6.7 recording. Never overwrite a reference from another baseline.
import assert from 'node:assert/strict';

export function humanoidRig(proof,kind){
    const legacy=proof.unity==='6000.2.6f2';
    if(!legacy)assert.match(proof.unity,/^6000\.7\.\d+f\d+$/);
    const prefix=legacy?kind+'-':'pkg'+kind;
    assert(proof.label.startsWith(prefix));
    const name=proof.label.slice(prefix.length);
    assert.match(name,/^(dummy|pilot|teddy)$/);
    assert.equal(proof.packageId,'dev.polyspecs.tests.pkg'+kind+name);
    return name;
}
