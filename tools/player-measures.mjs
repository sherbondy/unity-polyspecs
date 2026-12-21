// Compare binary32 samples from the same C# clients in a standalone
// player and a signed Lens. Integer payloads use exact 16-bit words.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const specs={
    queryarrays:{checks:168,count:564,key:'Cells',title:'Queries',
        clients:['QueryTrial.cs','CellCapture.cs','ContactWitness.cs'],
        phases:[[12,111],[24,222],[37,235],[50,248],[75,334],[78,352],[93,390],[106,393],[112,495],[121,502],[128,509],[135,516],[142,519],[145,528],[152,540],[159,552],[161,555],[163,559],[168,564]],
        digest:'5047d8f09356dcfbd70361106e8546e5af809d9cd2a3a2fdfa9af8f2823d683f'},
    polygonpaths:{checks:41,count:1223,key:'Cells',title:'Regions',
        clients:['ContoursTrial.cs','CellCapture.cs'],
        phases:[[2,62],[4,124],[6,186],[8,248],[10,310],[12,372],[24,902],[38,1094],[41,1223]],
        digest:'dd52efb60b8bdbacfffa1e8569e1f938a486ac0943dcf57531732eb94300953a'},
    tileedits:{checks:719,count:5268,key:'Cells',title:'Tile edits',
        clients:['BoardTrial.cs','CellCapture.cs','TickerTile.cs'],
        phases:[[21,34],[27,50],[51,188],[64,400],[74,514],[275,1986],[482,3458],[689,4930],[710,5183],[719,5268]],
        digest:'0ec585ffc0158840f9bb43e1102dbae78234d4395406056540763960a378c6d0'},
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
const driver=s=>s.key==='Cells'?'CellTrace.js':s.key==='Selection'?'GrabSelectionTrace.js':s.key==='Skin'?'SkinTrace.js':s.key==='Clock'?'FrameSeriesTrace.js':'TreeTrace.js';
const exporter=s=>s.key==='Cells'?'CellTrials.cs':s.key==='Selection'?'GrabSelectionTrials.cs':s.title+'Trials.cs';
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
    if(s.key==='Cells'){
        const bytes=Buffer.from(q.reference,'base64');
        const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
        assert.deepEqual(q.phases,s.phases);
        const attachments=proof.label==='queryarrays';
        if(attachments){
            assert.deepEqual(q.listReference,['PolygonCollider2D.GetPath','CompositeCollider2D.GetPath']);
            // On two clean player exports Unity registered the child sensor
            // and the solid in opposite orders. Keep both sequences raw.
            assert([s.digest,'dec73cfc11524b3b0dbe9b3d7500a03f370c96e098adfd61342f6b1d9b3b15f5'].includes(sha(bytes.subarray(0,495*4))),'Changed Unity query control');
            assert.equal(sha(bytes.subarray(495*4,528*4)),'4cf7126bde4975a7b645e0ecc444a3d5a66cfc476f72c58c8f4c6ec19939a2b0','Changed Unity contact lifecycle');
            assert.equal(sha(bytes.subarray(528*4)),'c29a4d0a73e7f1e95bfda79f9c193abced3e48e356c58d793372617519973c5a','Changed Unity moving platform');
            for(const stream of [a,b]){
                assert.equal(stream[250],2);
                assert.equal(stream[253],2);
                const pair=stream.slice(251,253);
                assert.deepEqual([...pair].sort(),[1,2]);
                assert.deepEqual(stream.slice(254,256),pair,'List and allocated attachment order disagree');
            }
        }else{
            assert.equal(sha(bytes),s.digest,'Changed Unity control for '+proof.label);
            assert.equal(q.listReference,undefined);
        }
        let exact=0,orderDifferences=0,worst=0;
        for(let i=0;i<count;i++){
            const error=Math.abs(a[i]-b[i]);
            if(error===0)exact++;
            else if(attachments&&[251,252,254,255].includes(i)){
                orderDifferences++;
                continue;
            }
            else assert(error<=1e-5,'Phase '+q.phases.findIndex(p=>p[1]>i)+' sample '+i+' differs by '+error);
            worst=Math.max(worst,error);
        }
        assert(orderDifferences===0||orderDifferences===4);
        return {checks,count,exact,orderDifferences,worst};
    }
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
    if(key==='Cells')return captureCells(lines,proof,folder,s);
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

function captureCells(lines,proof,folder,s){
    const {label}=proof,{title,count,checks,phases,clients}=s;
    const dir=resolve(folder,'..'),project=resolve(dir,'../../..');
    assert.equal(basename(dir),label);
    assert.match(basename(resolve(dir,'..')),/^Cells-[a-f0-9]{32}$/);
    const values=readFileSync(join(dir,'player.values'));
    const offsets=readFileSync(join(dir,'player.phases'));
    assert.equal(values.readInt32LE(),checks);
    assert.equal(values.length,4+count*4);
    assert.equal(offsets.length,phases.length*8);
    const log=read(join(dir,'../capture.log')).split(/\r?\n/);
    const marker='Cells | '+[label,phases.length,checks,count].join(' ');
    assert.equal(log.filter(l=>l.trim()===marker).length,1,'Unity control failed '+label);
    const stages=lines.filter(l=>l.startsWith(title+' phase '));
    assert.equal(stages.length,phases.length);
    for(const [i,p] of phases.entries()){
        assert.deepEqual([offsets.readInt32LE(8*i),offsets.readInt32LE(8*i+4)],p);
        assert.equal(stages[i],title+' phase '+i+' '+p.join(' '));
    }
    const root=join(project,'Assets/BoardValidation');
    for(const name of clients)assert.equal(hash(join(root,name)),hash('Validation/Runtime/'+name));
    assert.equal(hash(join(project,'AgentScripts/CellExport.cs')),hash('Validation/Editor/CellTrials.cs'));
    assert(read(join(folder,'Assets/Bridge.js')).includes(read('Validation/Interop/CellTrace.js').trim()));
    const got=readTrace(lines,title,count*4);
    proof.comparison={sources:sources(s),checks,count,phases,player:'StandaloneOSX',
        reference:values.subarray(4).toString('base64'),simulator:got.toString('base64')};
    if(label==='queryarrays')proof.comparison.listReference=['PolygonCollider2D.GetPath','CompositeCollider2D.GetPath'];
    return verifySamples(proof);
}
