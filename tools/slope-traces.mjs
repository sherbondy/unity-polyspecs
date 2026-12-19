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
const probe=unity=>hash(Buffer.concat(['Packages/Runtime/SlopeTrial.cs','Packages/Runtime/PackageTrial.cs',
    'Packages/PlayMode/SlopeChecks.cs','Packages/PlayMode/PackageChecks.cs','Editor/SlopeScenes.cs',
    unity==='6000.2.6f2'?'Fixtures/PackageTrials-6000.2.cs.txt':'Editor/PackageTrials.cs',
    'Interop/PackageTrace.js'].map(path=>readFileSync(new URL('../Validation/'+path,import.meta.url)))));
const total=48*43,nChecks=338;
export function compareSlope(a,b){
    for(const values of [a,b]){
        assert.equal(values.length,total);
        assert(values.every(Number.isFinite));
    }
    const stats={};
    for(const name of ['idle','stride','thigh','calf','foot'])stats[name]={tested:0,within:0,metres:0,degrees:0};
    let phase=0;
    for(let frame=0;frame<48;frame++){
        const start=frame*43;
        phase=Math.max(phase,Math.abs(a[start]-b[start]));
        for(let bone=0;bone<6;bone++){
            const i=start+1+bone*7;
            const metres=Math.hypot(...a.slice(i,i+3).map((x,j)=>x-b[i+j]));
            const left=a.slice(i+3,i+7),right=b.slice(i+3,i+7);
            const u=Math.hypot(...left),v=Math.hypot(...right),norm=u*v;
            assert(Math.abs(u-1)<.0001&&Math.abs(v-1)<.0001);
            const dot=left.reduce((s,x,k)=>s+x*right[k],0)/norm;
            const degrees=Math.acos(Math.min(1,Math.abs(dot)))*360/Math.PI;
            for(const key of [frame<24?'idle':'stride',['thigh','calf','foot'][bone>>1]]){
                const item=stats[key];
                item.tested++;
                if(metres<=.001&&degrees<=.25)item.within++;
                item.metres=Math.max(item.metres,metres);
                item.degrees=Math.max(item.degrees,degrees);
            }
        }
    }
    return {stats,phase};
}
export function captureSlope(lines,proof,parent){
    const name=proof.label.slice(6);
    assert.match(name,/^(dummy|pilot|teddy)$/);
    const directory=dirname(parent),id='slope'+name;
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
    proof.slope={client:probe(),reference:hash(expected),observed:hash(observed),frames:48,
        checks:nChecks,measurements:total,...compareSlope(reference.observations,values)};
    verifySlope(proof);
}
export function verifySlope(proof){
    assert.match(proof.label,/^slope-(dummy|pilot|teddy)$/);
    requireComparison(proof,proof.label,'pkgslope'+proof.label.slice(6));
    const a=proof.slope;
    assert.equal(a.client,probe(proof.unity));
    assert.equal(a.measurements,total);
    assert.equal(a.checks,nChecks);
    assert.equal(a.frames,48);
    assert(proof.checkpoints.includes('Package SlopeTrial | '+nChecks+' checks, '+total+' measurements sampled'));
    for(const item of [a.observed,a.reference])assert.match(item,/^[a-f0-9]{64}$/);
    for(const [name,n] of Object.entries({idle:144,stride:144,thigh:96,calf:96,foot:96})){
        const g=a.stats[name];
        assert.equal(g.tested,n,name);
        assert(Number.isInteger(g.within)&&g.within>=0&&g.within<=n);
        for(const error of [g.metres,g.degrees])assert(Number.isFinite(error)&&error>=0);
        assert.equal(g.within===n,g.metres<=.001&&g.degrees<=.25,name+' mismatch');
    }
    for(const field of ['degrees','metres'])
        assert.equal(Math.max(a.stats.idle[field],a.stats.stride[field]),
            Math.max(a.stats.thigh[field],a.stats.calf[field],a.stats.foot[field]));
    assert.equal(a.stats.idle.within+a.stats.stride.within,a.stats.thigh.within+a.stats.calf.within+a.stats.foot.within);
    assert(Number.isFinite(a.phase)&&a.phase>=0&&a.phase<=1e-5);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    for(const name of ['dummy','pilot','teddy']){
        const report=JSON.parse(readFileSync(new URL('../Validation/simulator/slope-'+name+'.json',import.meta.url)));
        verifySlope(report);
        console.log(name,Object.entries(report.slope.stats).map(([key,g])=>key+' '+g.within+'/'+g.tested).join(', '));
    }
}
