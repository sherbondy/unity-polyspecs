// An external observer records the Unity player and a second observer reads
// the signed Lens. Compare every reported value in order, including zeros.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const stages=['Influences','Sphere','Hemisphere','Cylinder','Box','Inner range','Distance','Transform','Center',
    'Middle','Outer','Drag','Rotation','Attraction','Vortex','Light','Restore','Custom axes','Meshes','3D','2D'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const measurements=1875,checks=190;
const marker='Wind tunnel | '+checks+' checks, '+measurements+' measurements PASS';
const offsets=21+2;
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
        if(i>0&&i<=14)assert.equal(end-start,120);
        let peak=0,equal=0,missed=0;
        for(;n<end;n++){
            const a=player.readFloatLE(4*(offsets+n)),b=lens.readFloatLE(4*(offsets+n));
            assert(Number.isFinite(a)&&Number.isFinite(b));
            if(Object.is(a,b))equal++;
            const d=Math.abs(a-b);
            if(d>peak)peak=d;
            if(d>1e-5)missed++;
        }
        return {stage,count:n-start,equal,peak,missed};
    });
}
function validBase64(data){
    const bytes=Buffer.from(data,'base64');
    assert.equal(bytes.toString('base64'),data);
    return bytes;
}
export function captureWind(lines,proof,parent,root='Validation'){
    const reference=read(join(parent,'wind.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('WindTunnel measurements '+checks+' '+measurements+' True')&&!log.includes('Exception:'));
    const rows=lines.filter(line=>line.startsWith('Wind '));
    const title=rows.shift();
    assert(title.startsWith('Wind stages '));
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
        const m=/^Wind data (\d+) (\S+)$/.exec(row);
        assert(m&&+m[1]===next);
        const bytes=validBase64(m[2]);
        assert.equal(bytes.length,Math.min(384,4*measurements-next));
        assert(bytes.length>0);
        bytes.copy(observed,4*offsets+next);
        next+=bytes.length;
    }
    assert.equal(next,4*measurements);
    proof.wind={source:hash(read(join(root,'Runtime/WindTunnelTrial.cs'))),
        desktop:reference.toString('base64'),desktopSha256:hash(reference),lens:observed.toString('base64'),
        lensSha256:hash(observed),summary:receipt(reference,observed)};
    verifyWind(proof,root);
}

export function verifyWind(p,root='Validation'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'windtunnel');
    assert.equal(p.packageId,'dev.polyspecs.tests.windtunnel');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=16);
    assert.equal(p.errors,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.wind,a=validBase64(record.desktop),b=validBase64(record.lens);
    assert.equal(record.source,hash(read(join(root,'Runtime/WindTunnelTrial.cs'))));
    assert.equal(record.desktopSha256,hash(a));
    assert.equal(record.lensSha256,hash(b));
    const actual=receipt(a,b);
    assert.deepEqual(actual,record.summary);
    for(const r of actual)assert.equal(r.missed,0,r.stage+' error '+r.peak);
    return actual;
}
