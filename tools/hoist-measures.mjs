// An external observer records the Unity player and a second observer reads
// the signed Lens. Compare every reported value in order, including zeros.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const stages=["Rail","Trolley 1","Trolley 2","Trolley 3","Trolley 4","Trolley 5","Trolley 6","Trolley 7","Trolley 8","Trolley 9","Trolley 10","Trolley 11","Trolley 12","Trolley 13","Trolley 14","Trolley 15","Trolley 16","Trolley 17","Trolley 18","Trolley 19","Trolley 20","Trolley 21","Trolley 22","Trolley 23","Trolley 24","Assemble","Wrist 1","Wrist 2","Wrist 3","Wrist 4","Wrist 5","Wrist 6","Wrist 7","Wrist 8","Wrist 9","Wrist 10","Wrist 11"];
const sizes=[76,54,54,54,54,54,54,54,54,123,54,54,54,54,54,54,114,54,54,54,54,54,54,54,114,268,65,65,65,65,339,65,65,65,65,65,355];
const hash=b=>createHash('sha256').update(b).digest('hex');
const measurements=3108,checks=96;
const marker='Hoist | '+checks+' checks, '+measurements+' measurements PASS';
const offsets=stages.length+2;
function receipt(player,lens){
    assert.equal(player.length,4*(offsets+measurements));
    assert.equal(lens.length,player.length);
    assert.equal(player.readUInt32LE(),stages.length);
    assert.equal(player.readUInt32LE(4),checks);
    assert(player.subarray(0,offsets*4).equals(lens.subarray(0,offsets*4)),'stage boundaries');
    let n=0;
    return stages.map((stage,i)=>{
        const start=n,end=player.readUInt32LE(8+4*i);
        assert(end>start&&end<=measurements&& (i<stages.length-1||end===measurements));
        assert.equal(end-start,sizes[i]);
        let peak=0,equal=0,missed=0;
        for(;n<end;n++){
            const a=player.readFloatLE(4*(offsets+n)),b=lens.readFloatLE(4*(offsets+n));
            assert(Number.isFinite(a)&&Number.isFinite(b));
            if(Object.is(a,b))equal++;
            const d=Math.abs(a-b);
            if(d>peak)peak=d;
            if(d>1e-5*Math.max(1,Math.abs(a)))missed++;
        }
        return {stage,count:n-start,equal,peak,missed};
    });
}
function validBase64(data){
    const bytes=Buffer.from(data,'base64');
    assert.equal(bytes.toString('base64'),data);
    return bytes;
}
export function captureHoist(lines,proof,parent,root='Validation'){
    const reference=read(join(parent,'hoist.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Hoist measurements '+checks+' '+measurements+' True')&&!log.includes('Exception:'));
    const rows=lines.filter(line=>line.startsWith('Hoist '));
    const title=rows.shift();
    assert(title.startsWith('Hoist stages '));
    const ends=JSON.parse(title.slice(12));
    assert.equal(ends.length,stages.length);
    const observed=Buffer.alloc(4*(offsets+measurements));
    observed.writeUInt32LE(stages.length);
    observed.writeUInt32LE(checks,4);
    for(const [i,a] of ends.entries()){
        assert(Number.isSafeInteger(a)&&a>0&&a<=measurements);
        observed.writeUInt32LE(a,8+i*4);
    }
    assert.equal(rows.pop(),marker);
    let next=0;
    for(const row of rows){
        const m=/^Hoist data (\d+) (\S+)$/.exec(row);
        assert(m&&+m[1]===next);
        const bytes=validBase64(m[2]);
        assert.equal(bytes.length,Math.min(384,4*measurements-next));
        assert(bytes.length>0);
        bytes.copy(observed,4*offsets+next);
        next+=bytes.length;
    }
    assert.equal(next,4*measurements);
    proof.hoist={source:hash(read(join(root,'Runtime/HoistTrial.cs'))),
        desktop:reference.toString('base64'),desktopSha256:hash(reference),lens:observed.toString('base64'),
        lensSha256:hash(observed),summary:receipt(reference,observed)};
    verifyHoist(proof,root);
}

export function verifyHoist(p,root='Validation'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'hoist');
    assert.equal(p.packageId,'dev.polyspecs.tests.hoist');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=16);
    assert.equal(p.errors,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.hoist,a=validBase64(record.desktop),b=validBase64(record.lens);
    assert.equal(record.source,hash(read(join(root,'Runtime/HoistTrial.cs'))));
    assert.equal(record.desktopSha256,hash(a));
    assert.equal(record.lensSha256,hash(b));
    const actual=receipt(a,b);
    assert.deepEqual(actual,record.summary);
    for(const r of actual)assert.equal(r.missed,0,r.stage+' error '+r.peak);
    return actual;
}
