// Retain observations and recompute all channel errors. Never accept a
// pass marker without the correct Unity reference and observer sources.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const definitions={
    arithmetic:['Arithmetic',773],
    extent:['Extent',26],
    libraryapi:['Library',31],
    highvolume:['HighVolume',30],
    residentcopy:['ResidentCopy',40],
    probebox:['Cube',110,'Cubemap','Cubemap and probe'],
    scalescreen:['HudSizing',37],
    scenecopies:['SceneCopies',25],
    spritegrid:['SpriteGrid',120],
    streamdata:['StreamData',43],
    cubecapture:['CubeCapture',9],
    mirrorview:['Mirror',0],
    waterview:['Water',0]
};
const sources=name=>{
    const paths=['Runtime/'+name+'Trial.cs','Editor/'+name+'Trials.cs','Interop/'+name+'Trace.js'];
    if(name==='ResidentCopy')paths.push('Editor/ResidentReference.cs','Runtime/ResidentCopyPlayer.cs');
    if(name==='SceneCopies')paths.push('Editor/SceneCopiesSetup.cs','PlayMode/SceneCopies37.cs');
    const hash=p=>createHash('sha256').update(readFileSync('Validation/'+p)).digest('hex');
    return Object.fromEntries(paths.map(p=>[p,hash(p)]));
};
const six=Array.from({length:6},(_,i)=>i);
const capture=[...six.map(i=>'base'+i),...six.map(i=>'mask'+i),'copy'];
function ensureFaces(rows,partial){
    const first=partial?six.map(i=>rows['base'+i]):rows;
    assert.equal(new Set(first.map(a=>a.slice(0,3).join())).size,6);
    if(partial){
        assert.notDeepEqual(rows.mask0,rows.base0);
        for(const i of six.slice(1))assert.deepEqual(rows['mask'+i],rows['base'+i]);
        assert.deepEqual(rows.copy,rows.base1);
    }
}

export function verifyRendering(proof,label){
    requireComparison(proof,label,label);
    assert(Object.hasOwn(definitions,label));
    const [name,checks,summary=name,title=summary]=definitions[label];
    const c=proof.comparison,ref=c.reference;
    assert.deepEqual(c.sources,sources(name));
    const partial=name==='CubeCapture',reflect=name==='Mirror'||name==='Water';
    let peak=0,channels=0,total=0,expected;
    if(partial||reflect){
        const ids=partial?capture:six,limit=partial?2:4;
        assert.equal(c.samples.length,ids.length);
        assert.deepEqual(Object.keys(ref),ids.map(String));
        const got=partial?{}:[];
        for(const [i,id] of ids.entries()){
            const row=c.samples[i];
            assert.equal(row.label,partial?'Cube face '+id:name+' '+id);
            for(const list of [row.sample,ref[id]]){
                assert(Array.isArray(list)&&list.length===15&&list.every(n=>Number.isInteger(n)&&n>=0&&n<=255));
            }
            for(const [k,actual] of row.sample.entries()){
                const err=Math.abs(actual-ref[id][k]);
                peak=Math.max(peak,err);total+=err;
                channels++;
            }
            got[id]=row.sample;
            assert.equal(row.peak,peak);
        }
        ensureFaces(ref,partial);ensureFaces(got,partial);
        assert(peak<=limit&&total<=channels,'Cube color difference');
        expected=(partial?'Cubemap capture | 9 checks':name+' faces | six directions')+' | peak '+peak+' PASS';
    }else{
        assert.deepEqual(c.samples,[]);
        assert.equal(ref.checks,checks);
        assert.equal(ref.summary,summary+' PASS');
        if(name==='Arithmetic'){
            assert.equal(ref.score,214997);assert(Math.abs(ref.sum+141.153091)<.002);
            assert.equal(c.kernels,6);
        }
        if(name==='ResidentCopy'){
            assert.deepEqual([ref.textureCPU,ref.cubeCPU],[4,2]);
            assert.equal(c.player.unity,proof.unity);
            assert.equal(c.player.api,'Metal');
            assert.equal(c.player.checks,ref.checks);
            assert.match(c.player.assembly,/^[0-9a-f]{64}$/);
            assert.deepEqual([c.player.textureCPU,c.player.cubeCPU],[7,3]);
        }
        if(name==='SceneCopies')assert.equal(ref.test,'SceneCopies37.Loads');
        expected=title+' | '+checks+' C# checks'+(name==='HudSizing'?', 21 pixels, steering, pinch and poke':
            name==='ResidentCopy'?', player CPU '+c.player.textureCPU+' '+c.player.cubeCPU:'')+' PASS';
    }
    assert.deepEqual(proof.checkpoints.filter(l=>l.endsWith(' PASS')),[expected]);
    return {channels,total,peak,checks};
}

export function captureRendering(lines,proof,folder){
    const [name]=definitions[proof.label];
    const reference=JSON.parse(readFileSync(join(folder,'..','reference.json'),'utf8'));
    const program=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
    const observer=readFileSync('Validation/Interop/'+name+'Trace.js','utf8').trim();
    assert(program.includes(observer),'Rebuild the signed experiment with the current observer');
    const samples=[];
    for(const l of lines){
        if(!/^(?:Cube face |Mirror \d|Water \d)/.test(l))continue;
        const [,label,data,peak]=l.match(/^([^|]+) \| (\d+(?:,\d+)+) \| peak (\d+)$/)||[];
        assert(data,'Incomplete pixel line');
        samples.push({label,sample:data.split(',').map(Number),peak:+peak});
    }
    const c=proof.comparison={sources:sources(name),reference,samples};
    if(name==='ResidentCopy')c.player=JSON.parse(readFileSync(join(folder,'..','player.json'),'utf8'));
    if(name==='Arithmetic')c.kernels=program.split('Invalid job branch ').length-1;
    verifyRendering(proof,proof.label);
}
