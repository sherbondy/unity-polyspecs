// Compare the independent Unity Play Mode and Lens Studio traces. The
// published result has errors and digests only, never source model poses.
import {readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
// The archived 6.2 runs used the pre-Flight selection list.
const probe=unity=>hash(Buffer.concat(['Packages/Runtime/AvatarTrial.cs','Packages/Runtime/PackageTrial.cs',
    'Packages/PlayMode/AvatarChecks.cs','Packages/PlayMode/PackageChecks.cs','Editor/AvatarScenes.cs',
    unity==='6000.2.6f2'?'Fixtures/PackageTrials-6000.2.cs.txt':'Editor/PackageTrials.cs',
    'Interop/PackageTrace.js'].map(path=>readFileSync(new URL('../Validation/'+path,import.meta.url)))));
const total=32*146,nChecks=578;
function group(){
    return {tested:0,within:0,metres:0,degrees:0};
}
export function compareAvatar(a,b){
    for(const values of [a,b]){
        assert.equal(values.length,total);
        assert(values.every(Number.isFinite));
    }
    const stats={input:group(),baseline:group(),endpoints:group(),oriented:group(),
        hints:group(),partial:group(),gaze:group(),upper:group(),lower:group(),allBones:group()};
    const distance=(i,n=3)=>Math.hypot(...a.slice(i,i+n).map((x,k)=>x-b[i+k]));
    const angle=i=>{
        const q=a.slice(i,i+4),r=b.slice(i,i+4);
        const norm=Math.hypot(...q)*Math.hypot(...r);
        assert(Math.abs(norm-1)<.005,'Invalid orientation at '+i);
        const dot=Math.abs(q.reduce((sum,x,k)=>sum+x*r[k],0))/norm;
        return 360*Math.acos(Math.min(1,dot))/Math.PI;
    };
    const test=(g,i,rotation=true)=>{
        g.tested++;
        const meters=distance(i),degrees=rotation?angle(i+3):0;
        g.metres=Math.max(g.metres,meters);
        g.degrees=Math.max(g.degrees,degrees);
        if(meters<=.001&&degrees<=.25)g.within++;
    };
    let pivotWeight=0,reachDelta=0;
    for(let frame=0;frame<32;frame++){
        const start=146*frame,phase=frame%16;
        test(stats.input,start);
        test(stats.input,start+7,false);
        pivotWeight=Math.max(pivotWeight,distance(start+10,1));
        for(let limb=0;limb<4;limb++){
            const goal=start+11+limb*10;
            test(stats.input,goal);
            test(stats.input,goal+7,false);
            const joint=start+51+limb*22,end=joint+14;
            for(let j=0;j<3;j++){
                test(stats.allBones,joint+j*7);
                if(!phase||phase===8)test(stats.baseline,joint+j*7);
            }
            test(stats.upper,joint);test(stats.lower,joint+7);
            if([1,3,4,10,14].includes(phase)){
                test(stats.endpoints,end,false);
                reachDelta=Math.max(reachDelta,distance(end+7,1));
            }
            if(phase===2||phase===3)test(stats.oriented,end);
            if([4,5,12,14,15].includes(phase))test(stats.hints,joint+7);
            if([5,9,11,15].includes(phase))test(stats.partial,end,false);
        }
        if(phase===6||phase===7)test(stats.gaze,start+139);
        test(stats.allBones,start+139);
    }
    return {stats,pivotWeight,reachDelta};
}
export function captureAvatar(lines,proof,parent){
    const name=proof.label.slice(7);
    assert.match(name,/^(dummy|pilot|teddy)$/);
    const directory=dirname(parent),id='avatar'+name;
    assert.equal(resolve(readFileSync(join(directory,'latest-pkg'+id+'.txt'),'utf8').trim()),parent);
    const expected=readFileSync(join(directory,'reference-'+id+'.json'));
    const reference=JSON.parse(expected);
    assert.equal(reference.key.toLowerCase(),id);
    assert.equal(reference.unity,proof.unity);
    assert.equal(reference.checks,nChecks);
    const chunks=[];
    let count=0;
    for(const line of lines){
        const m=line.match(/^Package data (\d+) ([A-Za-z0-9+/]+=*)$/);
        if(!m)continue;
        assert.equal(+m[1],count);
        const bytes=Buffer.from(m[2],'base64');
        assert.equal(bytes.toString('base64'),m[2]);
        chunks.push(bytes);count+=bytes.length;
    }
    assert.equal(count,4*total);
    const observed=Buffer.concat(chunks);
    const values=Array.from({length:total},(_,i)=>observed.readFloatLE(4*i));
    proof.avatar={client:probe(),reference:hash(expected),observed:hash(observed),frames:32,
        checks:nChecks,measurements:total,...compareAvatar(reference.observations,values)};
    verifyAvatar(proof);
}
export function verifyAvatar(proof){
    assert.match(proof.label,/^avatar-(dummy|pilot|teddy)$/);
    requireComparison(proof,proof.label,'pkgavatar'+proof.label.slice(7));
    const a=proof.avatar;
    assert.equal(a.client,probe(proof.unity));
    assert.equal(a.measurements,total);
    assert.equal(a.checks,nChecks);
    assert.equal(a.frames,32);
    assert(proof.checkpoints.includes('Package AvatarTrial | '+nChecks+' checks, '+total+' measurements sampled'));
    for(const item of [a.observed,a.reference])assert.match(item,/^[a-f0-9]{64}$/);
    for(const [name,n] of Object.entries({input:320,baseline:48,endpoints:40,oriented:16,hints:40,partial:32,
        gaze:4,upper:128,lower:128,allBones:416})){
        const g=a.stats[name];
        assert.equal(g.tested,n,name);
        assert(Number.isInteger(g.within)&&g.within>=0&&g.within<=n);
        for(const error of [g.metres,g.degrees])assert(Number.isFinite(error)&&error>=0);
        assert.equal(g.within===n,g.metres<=.001&&g.degrees<=.25,name+' mismatch');
    }
    // Keep internal consistency separate from equivalence to Mecanim.
    for(const field of ['reachDelta','pivotWeight'])assert(Number.isFinite(a[field])&&a[field]>=0);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    for(const name of ['dummy','pilot','teddy']){
        const report=JSON.parse(readFileSync(new URL('../Validation/simulator/avatar-'+name+'.json',import.meta.url)));
        verifyAvatar(report);
        console.log(name,Object.entries(report.avatar.stats).map(([key,g])=>key+' '+g.within+'/'+g.tested).join(', '));
    }
}
