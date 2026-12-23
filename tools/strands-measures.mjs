// Compare poses after LateUpdate in two independent players. Report each
// miss, including the first frame. Quaternion signs are interchangeable.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const revision='8345d25a8e4898b9d10415eda1cdb64faa5a9fdf',frames=192;
export const clips={springchain:'Damping',effector:'FullBodyIK',neckaim:'LookAt',
    pairmix:'SimpleMixer',armreach:'TwoBoneIK',maskmix:'WeightedMaskMixer'};
const samples=[1,...Array.from({length:24},(_,i)=>8*(i+1))];
const len=n=>4+samples.length*(4+28*n);
const sha=b=>createHash('sha256').update(b).digest('hex');
const title=label=>'Strands | '+clips[label]+' 192 frames';
export function readStrands(lines,label,n){
    assert(Object.hasOwn(clips,label)&&Number.isSafeInteger(n)&&n>=2&&n<=512);
    let dt=0,offset=0,done=false;
    const size=len(n),output=Buffer.alloc(size+frames*4);
    for(const line of lines){
        if(!line.startsWith('Strands '))continue;
        assert(!done);
        if(line.startsWith('Strands intervals ')){
            const [,first,data]=line.match(/^Strands intervals (\d+) (\[.*\])$/);
            assert.equal(+first,dt);
            const times=JSON.parse(data);
            assert.equal(times.length,48);
            for(const t of times){
                assert(Number.isSafeInteger(t)&&t>0&&dt<frames);
                output.writeUInt32LE(t,size+(dt++)*4);
            }
        }else if(line.startsWith('Strands data ')){
            const [,pos,chunk]=line.match(/^Strands data (\d+) ([A-Za-z0-9+/]+=*)$/);
            assert.equal(dt,frames);
            assert.equal(+pos,offset);
            const b=Buffer.from(chunk,'base64');
            assert.equal(b.toString('base64'),chunk);
            assert.equal(b.length,Math.min(384,size-offset));
            b.copy(output,offset);
            offset+=b.length;
        }else{
            assert.equal(line,title(label));
            done=true;
        }
    }
    assert(done&&dt===frames&&offset===size);
    assert.equal(output.readUInt32LE(0),n);
    return output;
}

function pose(bytes,offset){
    const row=Array.from({length:7},(_,i)=>bytes.readFloatLE(offset+i*4));
    assert(row.every(Number.isFinite));
    const [x,y,z,...r]=row,n=Math.hypot(...r);
    assert(Math.abs(1-n)<.001,'invalid joint orientation');
    return {x,y,z,r:r.map(v=>v/n)};
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const angle=(a,b)=>{
    const d=a.r.reduce((dot,x,i)=>dot+x*b.r[i],0);
    return Math.acos(Math.min(1,Math.abs(d)))*360/Math.PI;
};
export function compareStrands(bytes){
    const bones=bytes.readUInt32LE(0);
    assert(bones>=2&&bones<=512);
    const size=len(bones);
    assert.equal(bytes.length,size*2+frames*4);
    assert.equal(bytes.readUInt32LE(size),bones);
    const base=[],lens=[],groups=[];
    let close=0,moved=0,responded=0,offset=4,maxMeters=0,maxDegrees=0;
    for(const frame of samples){
        assert.equal(bytes.readUInt32LE(offset),frame);
        assert.equal(bytes.readUInt32LE(size+offset),frame);
        offset+=4;
        const stats={frame,close:0,meters:0,degrees:0,positionBone:-1,rotationBone:-1};
        for(let i=0;i<bones;i++,offset+=28){
            const a=pose(bytes,offset),b=pose(bytes,size+offset);
            const m=distance(a,b),deg=angle(a,b);
            if(!base[i]){base.push(a);lens.push(b)}
            if(m>stats.meters){stats.meters=m;stats.positionBone=i}
            if(deg>stats.degrees){stats.degrees=deg;stats.rotationBone=i}
            if(m<=.001&&deg<=.25){close++;stats.close++}
            if(distance(base[i],a)>.001||angle(base[i],a)>.25)moved++;
            if(distance(lens[i],b)>.001||angle(lens[i],b)>.25)responded++;
        }
        groups.push(stats);
        maxMeters=Math.max(maxMeters,stats.meters);
        maxDegrees=Math.max(maxDegrees,stats.degrees);
    }
    const times=Array.from({length:frames},(_,i)=>bytes.readUInt32LE(2*size+i*4));
    assert(times.every(n=>n>0));
    times.sort((a,b)=>a-b);
    return {frames,bones,samples:groups,count:bones*samples.length,close,moved,responded,maxMeters,maxDegrees,
        fps:frames*1e6/times.reduce((a,b)=>a+b),p95:times[Math.ceil(frames*.95)-1]/1000,
        late:times.filter(t=>30*t>1e6).length};
}
export function captureStrands(lines,proof,parent,report){
    const name=clips[proof.label];
    assert(name&&report.unity==='6000.7.1f1'&&report.accepted&&report.signatureVerified);
    const reference=readFileSync(join(parent,'strands.poses'));
    const n=reference.readUInt32LE(0);
    assert.equal(reference.length,len(n));
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Strands player '+name+' 192 '+n)&&!log.includes('Exception:'));
    const paths=readFileSync(join(parent,'bones.txt'),'utf8');
    assert.equal(paths.trimEnd().split(/\r?\n/).length,n);
    const pair=Buffer.concat([reference,readStrands(lines,proof.label,n)]);
    const bytes=gzipSync(pair,{level:9});
    proof.comparison={revision,paths:sha(paths),...compareStrands(pair),captureSha256:sha(bytes)};
    return bytes;
}
export function verifyStrands(proof,bytes){
    const label=proof.label;
    assert(Object.hasOwn(clips,label));
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+label);
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.mode,'Standalone');
    assert.equal(proof.errors,0);
    assert(proof.usage.entered>=5);
    assert(proof.checkpoints.includes(title(label))&&proof.checkpoints.some(k=>k.startsWith('60 frames |')));
    const {paths}=proof.comparison;
    assert.match(paths,/^[0-9a-f]{64}$/);
    const actual=compareStrands(gunzipSync(bytes,{maxOutputLength:2*len(512)+4*frames}));
    assert.deepEqual(proof.comparison,{revision,paths,...actual,captureSha256:sha(bytes)});
    assert(actual.moved>0,'The Unity actor did not move. Check rendering and Animator culling.');
    assert(actual.responded>0,'The exported rig did not move.');
    assert.equal(actual.close,actual.count,'A pose exceeded 1 mm or 0.25 degrees');
    return actual;
}
