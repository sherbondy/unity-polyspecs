import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const events=187,slots=256,marker='Cadence | '+events+' coroutine events';
const hash=data=>createHash('sha256').update(data).digest('hex');

export function captureCadence(lines,proof,parent,root='Validation/Players/Cadence'){
    const b=read(join(parent,'cadence.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Cadence checks '+events+' '+slots+' True')&&!log.includes('Exception:'));
    const prefix='Cadence groups ',groups=lines.filter(line=>line.startsWith(prefix));
    assert.equal(groups.length,1);
    proof.cadence={source:hash(read(join(root,'Runtime/CadenceTrial.cs'))),
        desktop:b.toString('base64'),desktopSha256:hash(b),lens:JSON.parse(groups[0].slice(prefix.length))};
    verifyCadence(proof,root);
}

export function verifyCadence(p,root='Validation/Players/Cadence'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'cadence');
    assert.equal(p.packageId,'dev.polyspecs.tests.cadence');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=5);
    assert.equal(p.errors,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.cadence,b=Buffer.from(record.desktop,'base64');
    assert.equal(b.toString('base64'),record.desktop);
    assert.equal(b.length,8+4*slots);
    assert.equal(record.source,hash(read(join(root,'Runtime/CadenceTrial.cs'))));
    assert.equal(record.desktopSha256,hash(b));
    assert.equal(b.readInt32LE(0),slots);
    assert.equal(b.readInt32LE(4),events);
    const phases=Array.from({length:slots},(_,i)=>b.readInt32LE(8+4*i));
    assert.equal(phases.filter(Boolean).length,events);
    for(const mark of phases)assert(!mark||mark>=11&&mark<460&&mark%10>=1&&mark%10<=3);
    assert.deepEqual(phases.slice(64,77),Array(13).fill(22));
    assert.deepEqual(phases.slice(140,147),[21,23,23,33,33,41,41]);
    assert.deepEqual(record.lens,phases);
    return events;
}
