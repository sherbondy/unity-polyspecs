// Keep time, visibility, scene poses and the signal's callback effect
// independent. A completed movie alone cannot verify the underlying tracks.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const frames=660,stride=91*4,size=frames*stride;
const sources='c62bc3ae417cc91c833fc89ee9a49411904b4ae3fa2c6acf3370f35dbfda07ec';
const labels=["Player","Character2","Main Camera","Follow Camera","Table","StaticCan","CanSubTimeline","Can","ElectricalSparks","SandSwirlsEffect","GoopSprayEffect","Ground"];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const id='dev.polyspecs.tests.cutscene';

export function readCutscene(lines){
    let frame=0,column=0,dt=0,done=false;
    const bytes=Buffer.alloc(size+frames*4);
    for(const line of lines){
        if(!line.startsWith('Cutscene '))continue;
        assert(!done,'Unexpected second capture');
        if(line.startsWith('Cutscene data ')){
            const [,step,start,list]=line.match(/^Cutscene data (\d+) (\d+) (\[.*\])$/);
            assert.equal(+step,frame+1);
            assert.equal(+start,column);
            assert(frame<frames&&dt===0);
            const numbers=JSON.parse(list);
            assert.equal(numbers.length,Math.min(36,91-column));
            for(const value of numbers){
                const pos=frame*stride+column*4;
                assert(Number.isFinite(value));
                if(column<4){
                    assert(Number.isSafeInteger(value));
                    bytes.writeInt32LE(value,pos);
                }else bytes.writeFloatLE(value,pos);
                if(++column===91){column=0;frame++}
            }
        }else if(line.startsWith('Cutscene intervals ')){
            assert.equal(frame,frames);
            const [,offset,chunk]=line.match(/^Cutscene intervals (\d+) (\[.*\])$/);
            assert.equal(+offset,dt);
            const values=JSON.parse(chunk);
            assert.equal(values.length,Math.min(48,frames-dt));
            for(const value of values){
                assert(dt<frames&&Number.isSafeInteger(value)&&value>0);
                bytes.writeUInt32LE(value,size+dt++*4);
            }
        }else{
            assert.equal(line,'Cutscene | 660 samples');
            assert.equal(dt,frames);
            done=true;
        }
    }
    assert(done,'Incomplete Timeline');
    return bytes;
}

const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function angle(q,p){
    const near=Math.min(distance(q,p),distance(q,p.map(v=>-v)));
    return 4*Math.asin(Math.min(1,near*.5))*180/Math.PI;
}
export function cutsceneFrames(bytes){
    assert.equal(bytes.length,size);
    return Array.from({length:frames},(_,f)=>{
        const numbers=Array.from({length:91},(_,k)=>k<4?
            bytes.readInt32LE(f*stride+k*4):bytes.readFloatLE(f*stride+k*4));
        assert(numbers.every(Number.isFinite));
        const [frame,mask,main,child,time,sub,volume]=numbers;
        assert.equal(frame,f+1);
        assert(mask>=0&&mask<1<<labels.length&&[0,1,2].includes(main)&&[0,1,2].includes(child));
        const samples=labels.map((_,i)=>{
            const p=7+i*7;
            const position=numbers.slice(p,p+3),rotation=numbers.slice(p+3,p+7);
            assert(Math.abs(Math.hypot(...rotation)-1)<.001);
            return {visible:!!(mask&(1<<i)),position,rotation};
        });
        return {frame,mask,main,child,time,sub,volume,samples};
    });
}
function events(rows){
    const transitions=(key)=>rows.filter((r,n)=>!n||r[key]!==rows[n-1][key]).map(x=>[x.frame,x[key]]);
    return {end:rows.at(-1).time,main:transitions('main'),child:transitions('child'),
        visibility:transitions('mask'),volume:transitions('volume'),
        childPeak:Math.max(...rows.map(x=>x.sub))};
}

// Both runs use the same target order. Keep these paired frame reads in one
// place so the documentation and the release check use identical readings.
function readPair(data){
    assert.equal(data.length,size*2+frames*4);
    return [cutsceneFrames(data.subarray(0,size)),cutsceneFrames(data.subarray(size,size*2)),
        Array.from({length:frames},(_,i)=>data.readUInt32LE(size*2+4*i))];
}

export function cutsceneViewerData(proof,bytes){
    const summary=verifyCutscene(proof,bytes);
    const [a,b,microseconds]=readPair(gunzipSync(bytes,{maxOutputLength:size*2+4*frames}));
    // The public chart contains only measured positions, distances, rotation
    // errors, clocks and activity masks. It never needs a model or a clip.
    const series=labels.map((label,i)=>({
        label, frames:a.map((frame,j)=>{
            const x=frame.samples[i],y=b[j].samples[i];
            return [...x.position,...y.position,distance(x.position,y.position)*1000,
                angle(x.rotation,y.rotation)];
        })
    }));
    return {format:1,source:sha(bytes),frames,series,
        p95:summary.p95,fps:summary.fps,late:summary.late,
        clock:a.map(({time,sub,mask,child,volume},i)=>[time,sub,mask,child,volume,
            b[i].time,b[i].sub,b[i].volume,microseconds[i]/1000])};
}

export function compareCutscene(data){
    const [a,b,microseconds]=readPair(data);
    const poses=Object.fromEntries(labels.map(key=>[key,{
        count:0,close:0,visible:0,visibleClose:0,distance:0,degrees:0,firstMiss:null,activationMisses:0
    }]));
    let clock=0,nested=0,volume=0;
    const times=[];
    for(let f=0;f<frames;f++){
        const x=a[f],y=b[f];
        const us=microseconds[f];
        assert(us>0);
        times.push(us);
        clock=Math.max(clock,Math.abs(x.time-y.time));
        nested=Math.max(nested,Math.abs(x.sub-y.sub));
        volume=Math.max(volume,Math.abs(x.volume-y.volume));
        for(let j=0;j<labels.length;j++){
            const u=x.samples[j],v=y.samples[j],stats=poses[labels[j]];
            const d=distance(u.position,v.position),r=angle(u.rotation,v.rotation);
            const close=d<=.01&&r<=1;
            if(!close&&stats.firstMiss===null)stats.firstMiss=f+1;
            stats.count++;
            if(close)stats.close++;
            if(u.visible!==v.visible)stats.activationMisses++;
            if(u.visible||v.visible){
                stats.visible++;
                if(close&&u.visible===v.visible)stats.visibleClose++;
            }
            stats.distance=Math.max(stats.distance,d);
            stats.degrees=Math.max(stats.degrees,r);
        }
    }
    times.sort((a,b)=>a-b);
    return {frames,clock,nested,volume,poses,unity:events(a),simulator:events(b),
        fps:frames*1e6/times.reduce((a,b)=>a+b),p95:times[Math.ceil(.95*frames)-1]/1000,
        late:times.filter(t=>t*30>1e6).length};
}

export function captureCutscene(lines,proof,parent,report){
    assert.equal(report.packageId,id);
    assert.equal(report.unity,'6000.7.1f1');
    assert(report.accepted&&report.signatureVerified);
    assert.equal(sha(readFileSync(join(parent,'../../Inputs/source.json'),'utf8').trim()),sources);
    assert.deepEqual(readFileSync(join(parent,'targets.txt'),'utf8').trim().split(/\r?\n/),labels);
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Cutscene recorded 660 frames with 0 errors')&&!log.includes('Exception:'));
    const reference=readFileSync(join(parent,'cutscene.values'));
    const replay=readCutscene(lines);
    assert.equal(reference.length,size);
    const pair=Buffer.concat([reference,replay]);
    const bytes=gzipSync(pair,{level:9});
    proof.comparison={sources,...compareCutscene(pair),captureSha256:sha(bytes)};
    return bytes;
}

export function verifyCutscene(proof,bytes){
    assert.equal(proof.packageId,id);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25000000);
    assert.equal(proof.errors,0);
    assert(proof.usage?.entered&&proof.usage?.reached);
    assert.equal(proof.comparison.captureSha256,sha(bytes));
    const result=compareCutscene(gunzipSync(bytes,{maxOutputLength:size*2+4*frames}));
    assert.deepEqual(proof.comparison,{sources,...result,captureSha256:sha(bytes)});
    for(const run of [result.unity,result.simulator]){
        assert(run.end>20&&run.childPeak>0&&run.visibility.length>=3);
        assert(run.volume.length>=2&&Math.abs(run.volume.at(-1)[1]-.1)<1e-6);
    }
    for(const field of ['main','child','visibility','volume'])
        assert.deepEqual(result.simulator[field],result.unity[field],field);
    assert(result.clock<.001&&result.nested<.001&&result.volume<.00001);
    for(const [name,pose] of Object.entries(result.poses)){
        assert.equal(pose.count,frames);
        assert.equal(pose.activationMisses,0,name);
        assert.equal(pose.close,frames,name);
    }
    return result;
}
