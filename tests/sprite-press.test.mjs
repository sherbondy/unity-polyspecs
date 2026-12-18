import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSpritePress,verifySpritePress,compareSpritePress} from '../tools/sprite-press.mjs';

const json=file=>JSON.parse(readFileSync('Validation/'+file+'.json'));
const reference=json('Fixtures/sprite-press/reference');
const layers=json('simulator/sprite-layers');
const normal=json('simulator/sprite-default');
const observed=layers.comparison.observed;

test('Sprite Press compares both actual 6.7 render paths at the same points and times',()=>{
    const a=verifySpritePress(layers),b=verifySpritePress(normal);
    assert.notEqual(layers.packageSha256,normal.packageSha256);
    assert.notEqual(layers.scriptSha256,normal.scriptSha256);
    assert.deepEqual(layers.comparison.sources,normal.comparison.sources);
    assert.equal(layers.comparison.unity,normal.comparison.unity);
    assert.equal(a.checks,44);
    assert.equal(a.measurements,69);
    assert.equal(a.points,132);
    assert.equal(a.withinTwo,true);
    assert(a.maximum<=2);
    // A measured discrepancy stays in the report even when every method
    // returned the expected value. Apply one tolerance to both recordings.
    assert.equal(b.points,a.points);
    assert.equal(b.withinTwo,b.maximum<=2);
    assert.deepEqual(b.errors.map(x=>[x.frame,x.point]),[[15,12],[75,16],[120,16]]);
    assert.equal(a.points-b.errors.length,129);
    assert(b.maximum>a.maximum);
    for(const summary of [a,b]){
        assert.equal(summary.frames.count,360);
        assert.equal(summary.active.skip,120);
        assert.equal(summary.active.count,240);
        assert.equal(summary.active.target,30);
        assert.equal(summary.active.meetsRate,summary.active.fps>=30);
        assert.equal(summary.active.meetsP95,summary.active.missed<=12);
    }
});

test('Sprite Press rejects dropped samples, stale or switched references and short windows',()=>{
    const fail=edit=>{
        const copy=structuredClone(layers);
        edit(copy.comparison.observed,copy);
        assert.throws(()=>verifySpritePress(copy));
    };
    fail(v=>v.timing.entries.pop());
    fail(v=>v.timing.entries[0][1]=0);
    fail(v=>v.timing.source='Preview 1');
    fail(v=>v.samples[1].weight=0);
    fail(v=>v.samples[1].width=640);
    fail(v=>v.samples[1].pixels.pop());
    fail(v=>v.samples[4].pixels[1]=256);
    fail(v=>v.samples.reverse());
    fail((v,p)=>p.comparison.unity='0'.repeat(64));
    fail((v,p)=>p.comparison.linearTransparency=false);
    fail((v,p)=>p.comparison.result.active.missed=0);
    fail((v,p)=>p.checkpoints.pop());
    fail((v,p)=>p.signatureVerified=false);
    for(let i=0;i<reference.measurements.length;i++){
        const values=structuredClone(observed.values);
        values.measurements[i]++;
        assert.throws(()=>compareSpritePress(reference,{...observed,values}));
    }
    const samples=structuredClone(observed.samples);
    samples[1].pixels[12]^=128;
    const c=compareSpritePress(reference,{...observed,samples});
    assert.equal(c.withinTwo,false);
    assert.equal(c.errors[0].point,4);
});

test('Sprite Press requires one ordered observation from a single Simulator session',()=>{
    const {samples,values,timing}=observed;
    const lines=samples.map(v=>'Sprite Press sample '+JSON.stringify(v));
    lines.push('Sprite Press data '+JSON.stringify(values),layers.checkpoints.at(-1));
    const tag='['+timing.source+'] [PolySpecs] ';
    const prints=[tag+'Frame intervals | begin '+timing.clock];
    for(let i=0;i<timing.entries.length;i+=24){
        const data=timing.entries.slice(i,i+24).map(v=>v.join(':')).join(' ');
        prints.push(tag+'Frame intervals | '+(i+1)+' 24 '+data);
    }
    prints.push(tag+lines.at(-1));
    assert.deepEqual(readSpritePress(lines,prints),observed);
    for(let i=0;i<lines.length;i++){
        assert.throws(()=>readSpritePress(lines.filter((_,j)=>j!==i),prints));
        assert.throws(()=>readSpritePress([...lines,lines[i]],prints));
    }
    assert.throws(()=>readSpritePress(lines,prints.filter((_,i)=>i!==5)));
    assert.throws(()=>readSpritePress(lines,prints.map((s,i)=>i===3?s.replace(tag,'[Simulator 4567] '):s)));
});
