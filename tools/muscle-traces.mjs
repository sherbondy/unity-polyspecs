// Keep the model, transforms, joint names and raw observations private.
// The public receipt has independent errors for forward and inverse conversion.
import assert from 'node:assert/strict';
import {humanoidRig} from './humanoid-replay.mjs';
import {requireComparison} from './simulator-receipt.mjs';
import {readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const client=()=>digest(Buffer.concat(['Packages/Runtime/MuscleTrial.cs','Packages/PlayMode/MuscleChecks.cs',
    'Packages/PlayMode/PackageChecks.cs','Editor/MuscleScenes.cs','Interop/PackageTrace.js'].map(path=>
    readFileSync(new URL('../Validation/'+path,import.meta.url)))));
const rigs={dummy:50,pilot:54,teddy:18},frames=12,checks=233;
const count=n=>10+frames*(146+n*7);
const group=()=>({tested:0,within:0,position:0,degrees:0});
export function compareMuscles(reference,observed,bones){
    const stats={bones:group(),body:group(),goals:group(),channels:{tested:0,within:0,max:0}};
    for(const values of [reference,observed]){
        assert.equal(values.length,count(bones));
        assert(values.every(Number.isFinite));
        assert.deepEqual(values.slice(0,3),[95,55,bones]);
        assert(new Set(values).size>1000,'Insufficient motion');
    }
    for(let i=0;i<10;i++)assert(Math.abs(reference[i]-observed[i])<=1e-5,'Incorrect rig metadata');
    let i=10;
    function angle(){
        const q=reference.slice(i,i+4),r=observed.slice(i,i+4);
        i+=4;
        const norm=Math.hypot(...q)*Math.hypot(...r);
        assert(Math.abs(norm-1)<.0005);
        const dot=Math.abs(q.reduce((v,x,j)=>v+x*r[j],0))/norm;
        return 360/Math.PI*Math.acos(Math.min(1,dot));
    }
    function pose(g,internal=false){
        const d=Math.hypot(...reference.slice(i,i+3).map((v,k)=>v-observed[i+k]));
        i+=3;
        const degrees=Math.max(angle(),internal?angle():0);
        g.tested++;
        g.position=Math.max(g.position,d);
        g.degrees=Math.max(g.degrees,degrees);
        if(d<=.001&&degrees<=.25)g.within++;
    }
    for(let f=0;f<frames;f++){
        pose(stats.body);
        for(let j=0;j<95;j++,i++){
            const error=Math.abs(reference[i]-observed[i]);
            stats.channels.tested++;
            stats.channels.max=Math.max(stats.channels.max,error);
            if(error<=.001)stats.channels.within++;
        }
        for(let j=0;j<4;j++)pose(stats.goals,true);
        for(let j=0;j<bones;j++)pose(stats.bones);
    }
    assert.equal(i,observed.length);
    return stats;
}
export function captureMuscles(lines,proof,parent){
    const name=humanoidRig(proof,'muscle'),key='muscle'+name,bones=rigs[name];
    const work=dirname(realpathSync(parent));
    assert(bones&&work===dirname(parent));
    assert.equal(readFileSync(resolve(work,'latest-pkg'+key+'.txt'),'utf8').trim(),realpathSync(parent));
    const bytes=readFileSync(resolve(work,'reference-'+key+'.json')),ref=JSON.parse(bytes);
    assert.equal(ref.checks,checks);
    assert.equal(ref.key.toLowerCase(),key);
    assert.equal(ref.unity,proof.unity);
    let size=0;
    const rows=[];
    for(const line of lines){
        const m=/^Package data (\d+) ([A-Za-z0-9+/]+=*)$/.exec(line);
        if(!m)continue;
        assert.equal(+m[1],size);
        const raw=Buffer.from(m[2],'base64');
        assert.equal(raw.toString('base64'),m[2]);
        rows.push(raw);size+=raw.length;
    }
    assert.equal(size,count(bones)*4);
    const raw=Buffer.concat(rows);
    const input=ref.observations,output=Array.from({length:size/4},(_,i)=>raw.readFloatLE(i*4));
    proof.muscles={client:client(),frames,checks,reference:digest(bytes),observed:digest(raw),
        measurements:size/4,metrics:compareMuscles(input,output,bones)};
    verifyMuscles(proof);
}
export function verifyMuscles(proof){
    const key=humanoidRig(proof,'muscle'),n=rigs[key],t=proof.muscles;
    assert(Number.isInteger(n));
    requireComparison(proof,proof.label,'pkgmuscle'+key);
    assert.equal(t.client,client());assert.equal(t.checks,checks);
    assert.equal(t.frames,frames);assert.equal(t.measurements,count(n));
    assert(proof.checkpoints.includes('Package MuscleTrial | '+checks+' checks, '+count(n)+' measurements sampled'));
    for(const hash of [t.reference,t.observed,proof.scriptSha256,proof.packageSha256])assert.match(hash,/^[a-f0-9]{64}$/);
    for(const [name,size] of Object.entries({body:1,bones:n,goals:4,channels:95})){
        const g=t.metrics[name],max=name==='channels'?g.max:g.position;
        assert.equal(g.tested,size*frames);
        assert(Number.isInteger(g.within)&&g.within>=0&&g.within<=g.tested);
        assert(Number.isFinite(max)&&max>=0);
        if(name!=='channels')assert(Number.isFinite(g.degrees)&&g.degrees>=0);
        assert.equal(g.within===g.tested,max<=.001&&(name==='channels'||g.degrees<=.25));
    }
    return t.metrics;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    for(const key of Object.keys(rigs)){
        const p=JSON.parse(readFileSync('Validation/simulator/muscle-'+key+'.json'));
        console.log(key,verifyMuscles(p));
    }
}
