// Independent sources for the saved-scene comparison. Accept only complete
// matrix runs. Ground truth and measurements never enter the game package.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,dirname,basename,join} from 'node:path';
import {digest} from './body-measures.mjs';
import {requireComparison} from './simulator-receipt.mjs';

function contents(folder,filename){
    const path=resolve(folder,filename);
    assert.equal(realpathSync(path),path);
    return readFileSync(path);
}
function pointer(folder,label){
    return contents(folder,'latest-'+label+'.txt').toString().trim();
}
function poses(x){
    assert.equal(x.frames.length,12);
    assert(x.moving.length&&x.moving.every(b=>typeof b==='boolean')&&x.moving.some(Boolean));
    for(const values of x.frames){
        assert.equal(values.length,x.moving.length);
        for(const v of values)assert(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite));
    }
}
function fromSeries(dir,kind,names){
    const choice=pointer(dir,kind);
    assert.match(choice,new RegExp('^'+kind+'-[a-f0-9]{32}\\.ndjson$'));
    const raw=contents(dir,choice);
    const records=raw.toString().trim().split('\n').map(x=>JSON.parse(x));
    assert.equal(records.length,names.length*5);
    const rows=new Map(names.map(name=>[name,[]]));
    for(const [i,r] of records.entries()){
        const run=Math.floor(i/names.length),slot=i%names.length;
        assert.equal(r.run,run);
        assert.equal(r.name,names[kind==='order'&&run%2?names.length-1-slot:slot]);
        assert.deepEqual(Object.keys(r).sort(),['frames','moving','name','run']);
        poses(r);
        rows.get(r.name).push(r);
    }
    return {hash:digest(raw),rows};
}
function fromLens(dir,kind,names,unity){
    const label='bodies-'+kind,path=join(dir,label);
    const proof=requireComparison(JSON.parse(contents('Validation/simulator',label+'.json')),label,'bodies'+kind,'Geometry2D');
    const pkg=contents(path,'PolySpecs.spk');
    assert.equal(pkg.length,proof.packageBytes);
    assert.equal(digest(pkg),proof.packageSha256);
    assert.equal(unity,proof.unity);
    const obs=contents('Validation/Interop','BodyTrace.js').toString().trim();
    assert.equal(proof.comparison.observerSha256,digest(obs));
    const data=contents(path,'captured.json').toString().trim();
    assert.equal(proof.comparison.samplesSha256,digest(data));
    const rows=JSON.parse(data);
    assert.deepEqual(rows.map(x=>x.name),names);
    for(const x of rows){
        poses(x);
        assert.equal(x[kind],100);
        assert.equal(x[kind==='native'?'script':'native'],0);
    }
    return {hash:digest(data),rows:new Map(rows.map(r=>[r.name,r]))};
}
export function loadSeries(parent,names,unity){
    assert.equal(names.length,54);
    assert.equal(new Set(names).size,names.length);
    const file=pointer(parent,'physics-series');
    assert.match(file,/^Builds\/SceneSeries-[a-f0-9]{32}$/);
    const folder=join(parent,basename(file));
    const lens=pointer(parent,'bodies');
    assert.equal(dirname(lens),parent);
    assert.match(basename(lens),/^Bodies-[a-f0-9]{32}$/);
    const paths=contents(folder,'paths.txt').toString().trim().split(/\r?\n/);
    assert.deepEqual(paths.map(x=>basename(x,'.unity')),names);
    const controls=Object.fromEntries(['bundle','order','plain'].map(k=>[k,fromSeries(folder,k,names)]));
    const observed=Object.fromEntries(['native','script'].map(k=>[k,fromLens(lens,k,names,unity)]));
    const hashes=Object.fromEntries(Object.entries({...controls,...observed}).map(([k,row])=>[k,row.hash]));
    return {hashes,controls,observed};
}
