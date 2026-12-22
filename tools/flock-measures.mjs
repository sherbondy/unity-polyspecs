// Each program owns its simulation. Match spawned agents once and keep
// that correspondence through steering, contacts and neighborhood changes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const frames=240, agents=48, stride=12+64*agents, size=frames*stride;
const id='dev.polyspecs.tests.flock';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const direction=(a,b)=>2*Math.asin(Math.min(1,distance(a,b)*0.5))*180/Math.PI;
const length=a=>Math.hypot(a[0],a[1],a[2]);

export function readFlock(lines){
    let at=0,done=false;
    const bytes=Buffer.alloc(size+4*frames);
    for(const line of lines){
        if(line.startsWith('Flock | ')){
            assert.equal(line,'Flock | 240 frames with 48 agents');
            assert(!done&&at===bytes.length);
            done=true;
        }else if(line.startsWith('Flock data ')){
            const m=/^Flock data (\d+) (\d+) ([A-Za-z0-9+/]{1,512}={0,2})$/.exec(line);
            assert(m&&!done&&at<size);
            assert.equal(+m[1],1+Math.floor(at/stride));
            assert.equal(+m[2],at%stride);
            const b=Buffer.from(m[3],'base64');
            assert.equal(b.toString('base64'),m[3]);
            assert.equal(b.length,Math.min(384,stride-at%stride));
            at+=b.copy(bytes,at);
        }else if(line.startsWith('Flock intervals ')){
            const m=/^Flock intervals (\d+) (\[[\d,]+\])$/.exec(line);
            assert(m&&!done&&at>=size);
            assert.equal(+m[1],(at-size)/4);
            const batch=JSON.parse(m[2]);
            assert.equal(batch.length,48);
            for(const dt of batch){
                assert(Number.isSafeInteger(dt)&&dt>0&&dt<=60000000);
                at=bytes.writeUInt32LE(dt,at);
            }
        }
    }
    assert(done,'Missing flock trace');
    return bytes;
}

export function decodeFlock(bytes){
    assert.equal(bytes.length,size);
    let offset=0;
    function i32(){const x=bytes.readInt32LE(offset);offset+=4;return x}
    function scalar(){
        const x=bytes.readFloatLE(offset);offset+=4;
        assert(Number.isFinite(x),'Nonfinite value at byte '+(offset-4));
        return x;
    }
    function vector(){return [scalar(),scalar(),scalar()]}
    return Array.from({length:frames},(_,frame)=>{
        assert.equal(i32(),frame+1);
        assert(Math.abs(scalar()-1/60)<1e-7,'Unexpected game clock');
        assert.equal(i32(),agents);
        return Array.from({length:agents},()=>{
            const p=vector(),d=vector(),count=i32();
            assert(Math.abs(length(d)-1)<5e-6&&count>=0&&count<agents,'Invalid direction or count');
            const heading=vector(),center=vector(),separation=vector();
            return {p,d,count,heading,center,separation};
        });
    });
}

// The original script divides the center sum by the neighbor count
// during Update. Its other readback vectors are still unnormalized.
// Recompute the next result from each runtime's own previous positions
// and headings. No simulation outputs are supplied to either build.
export function checkFlockKernel(rows){
    let checks=0,neighbors=0,active=0,close=0,unmatched=0,worst=0,first=null;
    for(let i=1;i<frames;++i){
        const prev=rows[i-1];
        for(let j=0;j<agents;j++){
            const a=prev[j],b=rows[i][j];
            const speed=distance(a.p,b.p)*60;
            assert(speed>=4.999&&speed<=8.001,'Unexpected speed at frame '+(i+1));
            const step=a.p.map((x,k)=>x+b.d[k]*speed/60);
            assert(distance(step,b.p)<1e-5,'Displacement disagrees with heading');
            const heading=[0,0,0],center=[0,0,0],separation=[0,0,0];
            let count=0;
            for(let n=0;n<agents;n++){
                if(n===j)continue;
                const other=prev[n],delta=other.p.map((x,k)=>x-a.p[k]);
                const r2=delta.reduce((s,x)=>s+x*x,0);
                if(r2>=6.25)continue;
                ++count;
                if(r2<1)++close;
                for(let k=0;k<3;k++){
                    heading[k]+=other.d[k];
                    center[k]+=other.p[k];
                    if(r2<1)separation[k]-=delta[k]/r2;
                }
            }
            if(count){
                ++active;
                neighbors+=count;
                for(let k=0;k<3;k++)center[k]/=count;
            }
            const gap=Math.max(distance(b.center,center),distance(b.separation,separation)/Math.max(1,length(separation)),distance(b.heading,heading));
            if(count!==b.count||gap>1e-4){
                ++unmatched;
                first??={frame:i+1,agent:j,count,read:b.count,gap};
            }
            worst=Math.max(worst,gap);
            ++checks;
        }
    }
    assert(active>0&&close>0&&checks===(frames-1)*agents);
    return {checks,active,neighbors,close,unmatched,first,worst};
}

function pairing(first,second){
    const order=first.map(a=>{
        const gaps=second.map(b=>distance(a.p,b.p)+distance(a.d,b.d));
        const nearest=Math.min(...gaps);
        assert(nearest<1e-3,'Different spawn position or direction, gap '+nearest);
        assert.equal(gaps.filter(x=>x<1e-3).length,1,'Ambiguous first frame');
        return gaps.indexOf(nearest);
    });
    assert.equal(new Set(order).size,agents);
    return order;
}

export function compareFlock(bytes){
    assert.equal(bytes.length,2*size+4*frames);
    const left=bytes.subarray(0,size),right=bytes.subarray(size,2*size);
    const a=decodeFlock(left),b=decodeFlock(right);
    const player=checkFlockKernel(a),simulator=checkFlockKernel(b);
    const order=pairing(a[0],b[0]);
    let poses=0,matched=0,counts=0,maxPosition=0,maxDegrees=0,firstMiss=null;
    const samples=[];
    for(let i=0;i<frames;i++){
        let position=0,degrees=0,ok=0;
        for(let j=0;j<agents;j++){
            const src=a[i][j],dst=b[i][order[j]];
            const p=distance(src.p,dst.p),angle=direction(src.d,dst.d);
            ++poses;
            if(p<=0.01&&angle<=1){++ok;++matched}
            else firstMiss??={frame:i+1,agent:j,position:p,degrees:angle};
            if(src.count===dst.count)++counts;
            position=Math.max(position,p);
            degrees=Math.max(degrees,angle);
        }
        maxPosition=Math.max(maxPosition,position);
        maxDegrees=Math.max(maxDegrees,degrees);
        if(!i||(i+1)%10===0)samples.push([i+1,ok,position,degrees]);
    }
    const times=Array.from({length:frames},(_,i)=>bytes.readUInt32LE(2*size+4*i));
    assert(times.every(t=>t>0&&t<=60000000));
    const fps=1e6*frames/times.reduce((s,t)=>s+t,0);
    const p95=times.toSorted((a,b)=>a-b)[Math.ceil(frames*0.95)-1]/1000;
    return {agents,frames,poses,matched,counts,firstMiss,maxPosition,maxDegrees,samples,
        player,simulator,fps,p95,late:times.filter(t=>t>1e6/30).length,
        unitySha256:sha(left),simulatorSha256:sha(right)};
}

const sources='1b433f87d2cdfef607f67c60968432fb1fd45acb0d473948c05ada55874b290d';
const revision='fdda4db1368df92fbacd8a644bbe6dc61d705441';

export function captureFlock(lines,proof,parent,report){
    assert.equal(report.packageId,id);
    assert.equal(report.unity,'6000.7.1f1');
    assert(report.accepted&&report.signatureVerified&&report.physX);
    const inputs=JSON.parse(readFileSync(join(parent,'../../Inputs/flock-inputs.json')));
    assert.equal(inputs.revision,revision);
    assert.equal(sha(JSON.stringify(inputs)),sources);
    const shader='Assets/Scripts/BoidCompute.compute';
    const cs=Object.keys(inputs.files).filter(x=>x.endsWith('.cs'));
    assert.equal(cs.length,5);
    for(const path of [...cs,shader,'Assets/Settings/Settings.asset','Assets/Scenes/Obstacles.unity']){
        const data=readFileSync(join(parent,'../..',path));
        assert.equal(sha(data),path===shader?inputs.guarded:inputs.files[path],path);
    }
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Flock reference 48 Metal compute=True')&&log.includes('Flock reference frames 240'));
    assert(!log.includes('Exception:'));
    const player=readFileSync(join(parent,'flock.values'));
    const replay=readFlock(lines);
    assert.equal(player.length,size);
    const samples=Buffer.concat([player,replay]);
    const bytes=gzipSync(samples,{level:9});
    proof.comparison={revision,sources,...compareFlock(samples),captureSha256:sha(bytes)};
    return bytes;
}

export function verifyFlock(proof,bytes){
    assert.equal(proof.packageId,id);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25000000&&proof.nativeBytes>0);
    assert.equal(proof.errors,0);
    assert(proof.usage?.entered&&proof.usage?.reached);
    assert.equal(proof.comparison.captureSha256,sha(bytes));
    const data=compareFlock(gunzipSync(bytes,{maxOutputLength:2*size+4*frames}));
    assert.deepEqual(proof.comparison,{revision,sources,...data,captureSha256:sha(bytes)});
    assert.equal(data.player.unmatched,0,'Unity kernel output mismatch');
    assert.equal(data.simulator.unmatched,0,'Simulator kernel output mismatch');
    return data;
}

// Maintain the same one-to-one assignment as the independent checks.
// This data is for the web viewer only. It is never an input to a Lens.
export function flockViewerData(proof,bytes){
    verifyFlock(proof,bytes);
    const pair=gunzipSync(bytes,{maxOutputLength:2*size+4*frames});
    const a=decodeFlock(pair.subarray(0,size)),b=decodeFlock(pair.subarray(size,2*size));
    const order=pairing(a[0],b[0]);
    const packed=Buffer.alloc(frames*agents*50);
    let at=0;
    for(let f=0;f<frames;f++)for(let j=0;j<agents;j++){
        for(const side of [a[f][j],b[f][order[j]]]){
            for(const x of [...side.p,...side.d])at=packed.writeFloatLE(x,at);
            at=packed.writeUInt8(side.count,at);
        }
    }
    assert.equal(at,packed.length);
    return {frames,agents,format:1,source:proof.packageSha256,data:packed.toString('base64')};
}
