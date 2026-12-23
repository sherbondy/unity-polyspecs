import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const counts=[25,42,105,127,129],marker='Gauge | 129 host checks PASS';
const hash=data=>createHash('sha256').update(data).digest('hex');
export function captureGauge(lines,proof,parent,root='Validation'){
    const b=read(join(parent,'gauge.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Gauge checks 129 5 True')&&!log.includes('Exception:'));
    const groups=lines.filter(line=>line.startsWith('Gauge groups '));
    assert.equal(groups.length,1);
    proof.gauge={source:hash(read(join(root,'Runtime/GaugeTrial.cs'))),
        desktop:b.toString('base64'),desktopSha256:hash(b),lens:JSON.parse(groups[0].slice(13))};
    verifyGauge(proof,root);
}
export function verifyGauge(p,root='Validation'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'gauge');
    assert.equal(p.packageId,'dev.polyspecs.tests.gauge');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=5);
    assert.equal(p.errors,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.gauge,b=Buffer.from(record.desktop,'base64');
    assert.equal(b.toString('base64'),record.desktop);
    assert.equal(b.length,28);
    assert.equal(record.source,hash(read(join(root,'Runtime/GaugeTrial.cs'))));
    assert.equal(record.desktopSha256,hash(b));
    assert.deepEqual(Array.from({length:7},(_,i)=>b.readInt32LE(i*4)),[5,129,...counts]);
    assert.deepEqual(record.lens,counts);
    return counts.at(-1);
}
