import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const ends=[61,74,90,107,124,224,273,300];
const count=ends.at(-1),marker='Chorus | '+count+' animator readings';
const hash=data=>createHash('sha256').update(data).digest('hex');
const sources=root=>Object.fromEntries(['Runtime/ChorusTrial.cs','Runtime/ChorusCapture.cs',
    'Runtime/ChorusCue.cs','Editor/ChorusExport.cs','Interop/ChorusTrace.js','Fixtures/Cadence.asmdef']
    .map(file=>[file,hash(read(join(root,file)))]));

export function captureChorus(lines,proof,parent,root='Validation/Players/Cadence'){
    const b=read(join(parent,'chorus.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Chorus checks '+count+' '+ends.length+' True')&&!log.includes('Exception:'));
    const prefix='Chorus marks ',groups=lines.filter(line=>line.startsWith(prefix));
    assert.equal(groups.length,1);
    const lens=[];
    for(const line of lines.filter(line=>line.startsWith('Chorus series '))){
        const [,offset,block]=/^Chorus series (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(String(lens.length),offset);
        const part=JSON.parse(block);
        assert(Array.isArray(part)&&part.length===Math.min(32,count-lens.length)&&part.length>0);
        lens.push(...part);
    }
    proof.chorus={sources:sources(root),desktop:b.toString('base64'),desktopSha256:hash(b),
        marks:JSON.parse(groups[0].slice(prefix.length)),lens};
    verifyChorus(proof,root);
}

export function verifyChorus(p,root='Validation/Players/Cadence'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'chorus');
    assert.equal(p.packageId,'dev.polyspecs.tests.chorus');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=5);
    assert.equal(p.errors,0);
    assert.equal(p.warningCount,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.chorus,b=Buffer.from(record.desktop,'base64');
    assert.equal(b.toString('base64'),record.desktop);
    assert.equal(b.length,8+4*(ends.length+count));
    assert.deepEqual(record.sources,sources(root));
    assert.equal(record.desktopSha256,hash(b));
    assert.equal(b.readInt32LE(0),ends.length);
    assert.equal(b.readInt32LE(4),count);
    assert.deepEqual(ends.map((_,i)=>b.readInt32LE(8+4*i)),ends);
    assert.deepEqual(record.marks,ends);
    assert(Array.isArray(record.lens)&&record.lens.length===count);
    const values=Array.from({length:count},(_,i)=>b.readFloatLE(8+4*(ends.length+i)));
    for(let i=0;i<count;i++){
        const actual=record.lens[i],expected=values[i];
        assert(Number.isFinite(actual)&&Number.isFinite(expected));
        assert(Math.abs(expected-actual)<=(Number.isInteger(expected)?0:1e-5),
            'Chorus measurement '+i+' expected '+expected+', got '+actual);
    }
    // The project must actually exercise a live state transition and both event paths.
    assert.deepEqual([0,1,2,3,4].map(i=>values[ends[4]+14+i*17+5]),[1,1,0.75,0.5,0]);
    assert.deepEqual(values.slice(ends[6],ends[6]+3),[1,0,1]);
    assert.deepEqual(values.slice(-6),[1,1,1,1,1,1]);
    return count;
}
