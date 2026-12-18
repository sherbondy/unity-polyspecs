// Compare observations emitted by the signed Lens with separately captured
// Unity data. The Lens contains the driver, never the expected observations.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const sources={
    "cargo": [
        "Runtime/CargoTrial.cs",
        "Editor/CargoTrials.cs",
        "Interop/CargoTrace.js"
    ],
    "customstyles": [
        "Runtime/PaletteTrial.cs",
        "Editor/PaletteTrials.cs",
        "Interop/PaletteTrace.js",
        "Fixtures/BannerLab/Palette.uss",
        "Fixtures/BannerLab/Planet.png"
    ],
    "enamel": [
        "Runtime/EnamelProbe.cs",
        "Editor/EnamelTrials.cs",
        "Interop/EnamelTrace.js",
        "Fixtures/Surface Studies/Clay.shadergraph",
        "Fixtures/Surface Studies/Stencil Ink.shadergraph"
    ]
};
const markers={
    cargo:'Cargo | 22 checks and 176 values recorded',
    customstyles:'Custom styles | class, hierarchy and style sheet changes recorded',
    enamel:'Enamel | three phases, twelve material checks and 42 pixel samples recorded'
};
const read=path=>readFileSync(new URL('../Validation/'+path,import.meta.url));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=label=>Object.fromEntries(sources[label].map(p=>[p,hash(read(p))]));
const reference=label=>JSON.parse(read('Fixtures/'+label+'/reference.json'));
const rows=(lines,prefix)=>lines.filter(l=>l.startsWith(prefix)).map(l=>JSON.parse(l.slice(prefix.length)));

export function observeStudy(label,lines){
    const marker=markers[label];
    assert(marker);
    assert.equal(lines.filter(l=>l===marker).length,1,'Missing or repeated end marker');
    if(label==='cargo'){
        const parts=rows(lines,'Cargo row ');
        assert.equal(parts.length,8);
        const values=[];
        for(const part of parts){
            assert.equal(part.start,values.length);
            assert.equal(part.values.length,22);
            assert(part.values.every(v=>Number.isInteger(v)&&(v|0)===v));
            values.push(...part.values);
        }
        return {checks:Number(marker.split(' ')[2]),values};
    }
    if(label==='customstyles'){
        const samples=rows(lines,'Palette | ');
        const dimensions=rows(lines,'Dimensions | ');
        assert.equal(samples.length,1);
        assert.equal(dimensions.length,1);
        return {...samples[0],layout:dimensions[0]};
    }
    return {snapshots:rows(lines,'Enamel sample ')};
}

export function compareStudy(label,unity,observed){
    assert(Object.hasOwn(markers,label));
    const {unity:version,...expected}=unity;
    assert.match(version,/^6000\.7\./);
    if(label==='cargo'){
        assert.equal(expected.checks,22);
        assert.equal(expected.values.length,176);
        assert.deepEqual(observed,expected);
        return {checks:observed.checks,values:observed.values.length};
    }
    if(label==='customstyles'){
        const stages=expected.samples.split('|');
        assert.equal(stages.pop(),'');
        assert.equal(stages.length,6);
        assert(stages.every(s=>s.split('/').length===15));
        assert.equal(new Set(stages).size,3);
        assert.match(expected.events,/^\+[A-F0-9]{32}-\+[A-F0-9]{8}\?[A-F0-9]{8}$/);
        assert.deepEqual(observed,expected);
        assert.equal(expected.layout.length,stages.length*24);
        assert.ok(expected.layout.every(Number.isInteger));
        return {stages:stages.length,fields:stages.length*15+expected.layout.length};
    }
    const frames=[36,85,130],checks=[7,10,12];
    const maximum={unlit:0,lit:0,edge:0};
    for(const {snapshots} of [expected,observed]){
        assert.deepEqual(snapshots.map(s=>s.frame),frames);
        assert.deepEqual(snapshots.map(s=>s.checks),checks);
        for(const s of snapshots){
            assert.equal(s.pixels.length,14);
            for(const rgb of s.pixels)assert(Array.isArray(rgb)&&rgb.length===3&&rgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255));
        }
    }
    for(const [phase,row] of observed.snapshots.entries()){
        const referencePixels=expected.snapshots[phase].pixels;
        for(const [i,rgb] of row.pixels.entries()){
            const key=i<8?'unlit':i<12?'lit':'edge';
            const limit=key==='lit'?8:3;
            for(const [channel,byte] of rgb.entries()){
                const delta=Math.abs(referencePixels[i][channel]-byte);
                maximum[key]=Math.max(maximum[key],delta);
                assert(delta<=limit,'Enamel '+row.frame+' sample '+i+' channel '+channel+' error '+delta+' exceeds '+limit);
            }
        }
    }
    return {checks:checks.at(-1),pixels:42,maximum};
}

export function verifyStudy(proof){
    const {label,comparison:c}=proof;
    assert(Object.hasOwn(markers,label));
    requireComparison(proof,label,label);
    assert.equal(c.marker,markers[label]);
    assert.deepEqual(c.sources,files(label));
    const unity=reference(label);
    assert.equal(proof.unity,unity.unity);
    assert.equal(c.unity,hash(JSON.stringify(unity)));
    const result=compareStudy(label,unity,c.observed);
    assert.deepEqual(c.result,result);
    return result;
}

export function captureStudy(lines,proof,folder){
    const {label}=proof;
    assert(Object.hasOwn(markers,label));
    const unity=JSON.parse(readFileSync(join(folder,'..','reference.json')));
    assert.deepEqual(unity,reference(label),'Compare with the exact Unity capture for this build');
    const observer=read(sources[label].find(p=>p.startsWith('Interop/'))).toString().trim();
    assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(observer),'Observer missing from package');
    const observed=observeStudy(label,lines);
    proof.comparison={sources:files(label),unity:hash(JSON.stringify(unity)),marker:markers[label],
        observed,result:compareStudy(label,unity,observed)};
    return verifyStudy(proof);
}
