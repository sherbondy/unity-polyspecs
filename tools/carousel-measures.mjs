// Compare Unity's migrated Prefab Workflows UI demo on both runtimes.
// Record integers and fingerprints only. No scene, strings or textures.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {cadence} from './playthroughs.mjs';
import {requireComparison} from './simulator-receipt.mjs';

const read=file=>readFileSync(file,'utf8');
const sha=data=>createHash('sha256').update(data).digest('hex');
const hash=file=>sha(readFileSync(file));
const manifest='Fixtures/carousel-inputs.json';
const pin=JSON.parse(read('Validation/'+manifest));
const marker='Wheel measured';
const refs={'Runtime/WheelReference.cs':'Assets/WheelReference.cs','Interop/Carousel.js':'Inputs/Carousel.js',
    'Editor/ExportCarousel.cs':'AgentScripts/ExportCarousel.cs'};
const stamps=()=>Object.fromEntries([manifest,'Fixtures/ugui27.patch',...Object.keys(refs)].map(key=>[key,hash('Validation/'+key)]));

export function carouselSummary({reference,simulator,microseconds}){
    const frames=pin.measuredFrames;
    assert.equal(frames.length,26);
    assert.equal(sha(JSON.stringify(reference)),pin.desktopSha256,'Changed desktop player control');
    assert.equal(reference.length,frames.length);
    assert.equal(simulator.length,frames.length);
    const selected=new Set(),active=new Set();
    let values=0;
    for(const [i,frame] of frames.entries()){
        const a=reference[i],b=simulator[i];
        // Index, activation, text/icon hashes, label color, skill slots,
        // card visibility, running emitters and forward vector × 10,000.
        assert.equal(a[0],frame);
        assert.equal(a.length,28);
        assert(a.every(Number.isSafeInteger));
        assert.deepEqual(b,a,'Different card state at frame '+frame);
        selected.add(b[1]);active.add(b[2]);
        values+=a.length-1;
    }
    assert.deepEqual([...selected].sort(),[0,1,2,3]);
    assert.deepEqual([...active].sort(),[0,1,2,3]);
    assert.equal(microseconds.length,192);
    assert(microseconds.every(n=>Number.isSafeInteger(n)&&n>0&&n<60000000));
    return {samples:frames.length,values,cards:active.size,...cadence(microseconds)};
}

export function verifyCarousel(proof){
    requireComparison(proof,'carousel','carousel');
    assert.equal(proof.unity,pin.unity);
    assert.equal(proof.objects,331);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    for(const [a,b] of [['entered','emittedMethods'],['reached','slots']])
        assert(Number.isSafeInteger(proof.usage[a])&&proof.usage[a]>0&&proof.usage[a]<=proof.usage[b]);
    const q=proof.comparison;
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(q.commit,pin.revision);
    assert.equal(q.commit,JSON.parse(read('Validation/projects.lock.json'))[pin.project]);
    assert.deepEqual(q.sources,stamps());
    assert.equal(proof.checkpoints.filter(s=>s===marker).length,1);
    const result=carouselSummary(q);
    assert.deepEqual(q.result,result);
    return result;
}

export function captureCarousel(lines,proof,folder){
    const root=resolve('.work/Unity67/Carousel');
    const out=dirname(resolve(folder));
    assert.equal(dirname(out),join(root,'Builds'));
    assert.match(basename(out),/^Carousel-[a-f0-9]{32}$/);
    assert.equal(resolve(folder),join(out,'Project'));
    assert.equal(realpathSync(folder),resolve(folder));
    const expected=stamps();
    for(const [key,source] of Object.entries(refs))
        assert.equal(hash(join(root,source)),expected[key],source);
    for(const [key,digest] of Object.entries(pin.files)){
        assert(key.startsWith('Assets/')&&!key.includes('..'));
        assert.equal(hash(join(root,key)),digest,key);
    }
    const ext=read('Validation/Interop/Carousel.js');
    assert(read(join(folder,'Assets/Bridge.js')).includes(ext.trim()),'Missing input replay');
    const log=read(join(out,'capture.log')).split(/\r?\n/);
    assert.equal(log.filter(l=>l.trim()==='Wheel recorded 26 frames and 0 errors').length,1,'Check the Unity player');
    const reference=read(join(out,'wheel.ndjson')).trim().split(/\r?\n/).map(row=>JSON.parse(row));
    const rows=lines.filter(l=>/^(?:Wheel |Pace )/.test(l));
    assert.equal(rows.pop(),marker);
    const simulator=[],microseconds=[];
    for(const row of rows){
        if(row.startsWith('Wheel [')){
            const values=JSON.parse(row.slice(6));
            assert(values[0]>microseconds.length&&values[0]<=microseconds.length+32);
            simulator.push(values);
        }else{
            assert.match(row,/^Pace(?: [1-9]\d*){32}$/);
            microseconds.push(...row.slice(5).split(' ').map(Number));
        }
    }
    const q={player:'StandaloneOSX',commit:pin.revision,sources:expected,reference,simulator,microseconds};
    proof.checkpoints.push(marker);
    proof.comparison={...q,result:carouselSummary(q)};
    verifyCarousel(proof);
}
