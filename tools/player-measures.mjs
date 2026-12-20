// Compare binary32 samples from the same C# clients in a standalone
// player and a signed Lens. Integer payloads use exact 16-bit words.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const specs={
    'xr-selection':{checks:145,count:1382,key:'Selection',title:'Selection',
        clients:['SelectionTrial.cs','SelectionCapture.cs']},
    deformation:{checks:221,count:5390,key:'Skin',title:'Deformation',
        clients:['DeformationTrial.cs','SkinCapture.cs']},
    hierarchy:{checks:146,count:503,key:'Tree',title:'Hierarchy',
        clients:['HierarchyTrial.cs','HierarchyWitness.cs','TreeCapture.cs']},
    duration:{checks:63,count:2176,key:'Clock',title:'Frame',
        clients:['FrameTrial.cs','ClockCapture.cs']}
};
const resultLine=({title,checks,count})=>title+' | '+checks+' checks, '+count+' measurements PASS';
const driver=s=>s.key==='Selection'?'GrabSelectionTrace.js':s.key==='Skin'?'SkinTrace.js':s.key==='Clock'?'FrameSeriesTrace.js':'TreeTrace.js';
const exporter=s=>s.key==='Selection'?'GrabSelectionTrials.cs':s.title+'Trials.cs';
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const read=file=>readFileSync(file,'utf8');
function sources(s){
    const files=[...s.clients.map(x=>'Runtime/'+x),'Editor/'+exporter(s),'Interop/'+driver(s)];
    return Object.fromEntries(files.map(path=>[path,hash('Validation/'+path)]));
}
function unpack(encoded,count){
    const b=Buffer.from(encoded,'base64');
    assert.equal(b.toString('base64'),encoded);
    assert.equal(b.length,4*count);
    const floats=Array.from({length:count},(_,i)=>b.readFloatLE(4*i));
    assert(floats.every(Number.isFinite));
    return floats;
}
const angles=new Set([80,253,291,329,367,388].flatMap(first=>Array.from({length:6},(_,i)=>first+i)));
export function verifySamples(proof){
    const s=specs[proof.label];
    assert(s&&Object.hasOwn(specs,proof.label));
    requireComparison(proof,proof.label,proof.label==='xr-selection'?'selection':proof.label);
    const {checks,count}=s;
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(line=>line===resultLine(s)).length,1);
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources(s));
    assert.equal(q.checks,checks);
    assert.equal(q.count,count);
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    const a=unpack(q.reference,count),b=unpack(q.simulator,count);
    if(proof.label==='xr-selection'){
        for(const v of [a,b]){
            const close=(start,expected)=>expected.forEach((n,i)=>assert(Math.abs(v[start+i]-n)<=.00005,
                'Unexpected socket value '+(start+i)));
            assert.equal(v[0],101);
            assert.deepEqual(v.slice(1228,1230),[0,1]); // pre-flush counts in the pinned XRI player
            close(1230,[.2,.08,.09,.12,0,.3,.4,.9]);
            close(1268,[.0088,.0117,.0096]); // fixed scale is relative to the initial size
            close(1283,[.15,.16,.17,.33,.44,1.05]);
            close(1319,[.13538462,.16,.09846154]); // aspect-preserving fit
            close(1334,[.33,.51,1.05]); // one 7 cm offset on drop
            close(1379,[.11,.13,.08]);
        }
        let peak=0,exact=0;
        for(let i=0;i<count;i++){
            const delta=Math.abs(a[i]-b[i]);
            assert(delta<=5e-5,'Selection sample '+i);
            if(!delta)exact++;
            peak=Math.max(peak,delta);
        }
        return {checks,count,exact,peak};
    }
    if(proof.label==='deformation'){
        // The driver reads two views of the last submitted draw. There
        // is no motion-vector pass in this project. The buffers must
        // agree even across an asset replacement and a flag change.
        const switches=[1,1,1,1,0,0,1,1,1,1,1,1];
        for(const v of [a,b]){
            assert.deepEqual(v.slice(0,4),[1,1,0,0]);
            for(const [phase,on] of switches.entries()){
                const i=296+235*phase;
                const target=phase>=7&&phase<=10?57:49;
                assert.deepEqual(v.slice(i,i+2),[target,target]);
                assert.equal(v[i+82],on);
                for(let j=i+2;j<i+82;j+=2)assert.equal(v[j],v[j+1],'Unexpected motion vector history');
                if(phase<11)for(const start of [i+153,i+229])
                    assert.deepEqual(v.slice(start,start+6),[2,0,1,2,3,0]);
            }
        }
        let peak=0,exact=0;
        for(let i=0;i<count;i++){
            const delta=Math.abs(a[i]-b[i]);
            assert(delta<=5e-5,'Deformation sample '+i);
            if(!delta)exact++;
            peak=Math.max(peak,delta);
        }
        return {checks,count,exact,peak};
    }
    if(proof.label==='duration'){
        for(let i=0;i<count;i++){
            assert(Number.isInteger(a[i])&&a[i]>=0&&a[i]<65536);
            assert.equal(a[i],b[i],'Clock word '+i);
        }
        // Decoded numerator and denominator at the first, twelfth and
        // thirteenth update. Include the return to the engine clock.
        const rate=i=>a[i+4]+65536*a[i+5];
        assert.deepEqual([rate(1760),a[1768],rate(2080),rate(2112),rate(2144)],
            [30000,1001,24,30000,141120000]);
        return {checks,count,exact:count};
    }
    assert.deepEqual(a.slice(38,54),[2,4,5,2,4,5,1,2,3,4,5,2,3,4,5,10]);
    assert(a.includes(4800)&&a.includes(3801)&&a.includes(3201));
    let exact=0,scalar=0,degrees=0;
    for(let i=0;i<count;i++){
        const d=Math.abs(a[i]-b[i]);
        if(i<54||i>=409){assert(Number.isInteger(a[i]));assert.equal(a[i],b[i],'Hierarchy event '+i);exact++}
        else if(angles.has(i))degrees=Math.max(degrees,d);
        else scalar=Math.max(scalar,d);
    }
    assert(scalar<=.00001&&degrees<=.001,'Transform values exceed the declared limits');
    return {checks,count,exact,scalar,degrees};
}
export function captureSamples(lines,proof,folder){
    const s=specs[proof.label],{key,title,count,checks,clients}=s;
    const dir=resolve(folder,'..'),lab=resolve(dir,'../..');
    assert.match(basename(dir),new RegExp('^'+key+'Case-[a-f0-9]{32}$'));
    const ref=readFileSync(join(dir,key.toLowerCase()+'.values'));
    assert.equal(ref.readInt32LE(),checks);
    assert.equal(ref.length,4+4*count);
    const message=key+' measurements '+checks+' '+count+' True';
    assert(read(join(dir,'capture.log')).split(/\r?\n/).some(x=>x.trim()===message));
    const roots=['Assets','AgentScripts'].map(f=>join(lab,f,key+'Cases')).filter(existsSync);
    assert.equal(roots.length,1);
    for(const name of clients)assert.equal(hash(join(roots[0],name)),hash('Validation/Runtime/'+name));
    assert.equal(hash(join(lab,'AgentScripts',key+'Export.cs')),hash('Validation/Editor/'+exporter(s)));
    const code=read(join(folder,'Assets/Bridge.js'));
    assert(code.includes(read('Validation/Interop/'+driver(s)).trim()));
    const data=readTrace(lines,title,count*4);
    proof.comparison={sources:sources(s),checks,count,player:'StandaloneOSX',
        reference:ref.subarray(4).toString('base64'),simulator:data.toString('base64')};
    verifySamples(proof);
}
