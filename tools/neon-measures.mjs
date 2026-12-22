// The same Unity project runs once in a macOS Metal player and once as
// a standalone Lens. Match every frame, including transitions and misses.
import {checkFrame} from './game-frame.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const commit='d6fec18b943393031e54c0473e4fcfcb1d66373a';
const files=["Runtime/ImpulseCapture.cs","Editor/ImpulsePlayer.cs","Editor/ImpulseExport.cs","Interop/ShooterTrace.js","Interop/GameFrame.js"];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources=()=>Object.fromEntries(files.map(f=>[f,digest(readFileSync('Validation/'+f))]));
const marker='Shooter | 371 frames sampled PASS';
const columns=['started','score','health','firing','wave','enemies','bullets','bodies','shapes','contacts','aimX','aimY'];
const frames=371,stride=columns.length,count=frames*stride;
const exclude='Unity.U2D.RadianceCascades.RadianceCascades2DGIFeature';

function bytes64(value,n){
    const b=Buffer.from(value,'base64');
    assert.equal(b.toString('base64'),value);
    assert.equal(b.length,n*4);
    return b;
}
function floats(values){
    const bytes=Buffer.alloc(values.length*4);
    values.forEach((v,i)=>{
        assert(Number.isFinite(v)&&Number.isFinite(Math.fround(v)));
        bytes.writeFloatLE(v,4*i);
    });
    return bytes.toString('base64');
}
export function shooterReference(log,raw,unity,inputs){
    const lines=log.split(/\r?\n/);
    assert(!lines.some(l=>/Exception:|Error:|Assertion failed/.test(l)));
    assert(lines.some(l=>l.includes('Initializing Metal device caps')));
    assert(lines.some(l=>/^Impulse-screen 640 480 1\.333\d+ effects-off=1$/.test(l)));
    assert.equal(lines.filter(l=>l.startsWith('Impulse-captured ')).length,1);
    const rows=raw.trim().split(/\r?\n/).map(l=>l.split('|').map(Number));
    assert.equal(rows.length,frames);
    const all=[],controls=[];
    for(const [i,[frame,x,y,press,...results]] of rows.entries()){
        assert.equal(frame,i+10);
        assert.equal(results.length,stride);
        assert.equal(press,+((frame===12||frame===13)||frame>17&&frame<378));
        assert(x>=0&&y>=0&&x<=640&&y<=480);
        if(frame>=17){
            const a=(frame-17)/21;
            assert(Math.abs(x/640-.5-.25*Math.sin(a))<1e-6);
            assert(Math.abs(y/480-.5-.4*Math.cos(a))<1e-6);
        }
        controls.push(x,y,press);
        all.push(...results);
    }
    assert(lines.includes('Impulse-captured '+frames+' score='+all[all.length-stride+1]+' life='+all[all.length-stride+2]+' playing=True'));
    return {unity,platform:'StandaloneOSX',renderer:'Metal',project:'Unity-Technologies/PhysicsExamples2D',
        commit,inputs,entry:'Shooter',excludedRendererFeatures:[exclude],sources:sources(),clock:60,frames,
        screen:[640,480],seed:4859,encoding:'float32le',columns,controls:floats(controls),samples:floats(all)};
}

export function compareShooter(player,lens){
    const a=bytes64(player,count),b=bytes64(lens,count);
    let exact=0,maxAim=0,shots=0,peak=0,points=0;
    for(let i=0;i<count;i++){
        const k=i%stride,x=a.readFloatLE(4*i),y=b.readFloatLE(4*i);
        assert(Number.isFinite(x)&&Number.isFinite(y));
        const gap=Math.abs(y-x);
        if(!gap)exact++;
        if(k>=10)maxAim=Math.max(maxAim,gap);
        if(k===3)shots+=+!!x;
        if(k===6)peak=Math.max(peak,x);
        if(k===1)points=x;
        assert(gap<=(k>=10?1e-5:0),'Frame '+(10+Math.floor(i/stride))+' '+columns[k]+': '+x+' vs '+y);
    }
    assert.equal(shots,360);
    assert(points>0&&peak>0);
    return {frames,count,exact,maxAim,firingFrames:shots,peakBullets:peak,score:points};
}

export function shooterSummary(lines,script){
    assert.equal(lines.filter(l=>l===marker).length,1);
    assert(script.includes(readFileSync('Validation/Interop/ShooterTrace.js','utf8').trim()));
    const stats=lines.filter(l=>l.startsWith('Shooter commands '));
    assert.equal(stats.length,1);
    const [,peak,draws]=/^Shooter commands (\d+) (\d+)$/.exec(stats[0])||[];
    const microseconds=[];
    for(const line of lines.filter(l=>l.startsWith('Shooter intervals '))){
        const [,offset,block]=/^Shooter intervals (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(offset,String(microseconds.length));
        const data=JSON.parse(block);
        assert(Array.isArray(data)&&data.length===Math.min(70,380-microseconds.length)&&data.length>0);
        microseconds.push(...data);
    }
    assert.equal(microseconds.length,380);
    const instances=lines.filter(l=>l.startsWith('Shooter instances '));
    assert.equal(instances.length,1);
    const [,aggregated,groups,stars]=/^Shooter instances (\d+) (\d+) (\[.*\])$/.exec(instances[0])||[];
    return {sources:sources(),commands:+draws,peak:+peak,microseconds,
        instances:{combined:+aggregated,submissions:+groups,layers:JSON.parse(stars)},
        samples:readTrace(lines,'Shooter',4*count).toString('base64')};
}

export function verifyShooter(proof){
    requireComparison(proof,'shooter','impulse');
    checkFrame(proof.comparison.image,96);
    assert(proof.nativeBytes>0&&proof.usage?.entered>0&&proof.diagnostics.includes('PS191'));
    const x=proof.comparison,r=JSON.parse(readFileSync('Validation/neon-shooter.json','utf8'));
    assert.equal(proof.checkpoints.filter(l=>l===marker).length,1);
    assert.deepEqual(x.sources,sources());
    assert.deepEqual(r.sources,sources());
    assert.equal(r.unity,proof.unity);
    assert.equal(r.commit,commit);
    assert.equal(r.entry,'Shooter');
    assert.equal(r.renderer,'Metal');
    assert.equal(r.seed,4859);
    assert.equal(r.clock,60);
    assert.equal(r.frames,frames);
    assert.deepEqual(r.screen,[640,480]);
    assert.deepEqual(r.columns,columns);
    assert.deepEqual(r.excludedRendererFeatures,[exclude]);
    assert.equal(r.encoding,'float32le');
    assert.equal(r.platform,'StandaloneOSX');
    assert.deepEqual(r.inputs.counts,{cs:40,unity:2,prefab:11,uxml:1,uss:1,shader:4});
    assert.match(r.inputs.digest,/^[a-f0-9]{64}$/);
    bytes64(r.controls,frames*3);
    assert(Number.isSafeInteger(x.peak)&&x.peak>0&&Number.isSafeInteger(x.commands)&&x.commands>x.peak);
    const {combined,submissions,layers}=x.instances;
    assert(Number.isSafeInteger(combined)&&Number.isSafeInteger(submissions));
    assert(combined<=x.commands&&combined>=submissions&&submissions>=0);
    assert.deepEqual(layers.map(row=>row[0]),[320,200,120,40]);
    for(const [count,triangles] of layers)
        assert(Number.isInteger(triangles)&&triangles%2===0&&triangles>=0&&triangles<=count*2);
    assert(combined>submissions&&submissions>0);
    assert(layers.every(row=>row[1]>0));
    const t=x.microseconds;
    assert(Array.isArray(t)&&t.length===380&&t.every(v=>Number.isSafeInteger(v)&&v>0));
    return {...compareShooter(r.samples,x.samples),fps:t.length*1e6/t.reduce((s,v)=>s+v,0),
        p95:t.slice().sort((a,b)=>a-b)[Math.ceil(t.length*.95)-1]/1000,late:t.filter(v=>30*v>1e6).length};
}
