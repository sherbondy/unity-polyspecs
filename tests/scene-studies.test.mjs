import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareStudy,observeStudy,verifyStudy} from '../tools/study-evidence.mjs';

const recorded=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
const captured=label=>JSON.parse(readFileSync('Validation/Fixtures/'+label+'/reference.json'));
const change=(data,edit)=>{
    const copy=structuredClone(data);
    edit(copy);
    return copy;
};

test('serialized maps and comparer values match a Unity scene save, reload and object clone',()=>{
    const p=recorded('cargo');
    assert.deepEqual(verifyStudy(p),{checks:22,values:176});
    const {observed,marker}=p.comparison;
    for(let i=0;i<observed.values.length;i++){
        const wrong=change(observed,s=>s.values[i]^=1);
        assert.throws(()=>compareStudy(p.label,captured(p.label),wrong));
    }
    const lines=Array.from({length:8},(_,index)=>{
        const start=index*22;
        return 'Cargo row '+JSON.stringify({start,values:observed.values.slice(start,start+22)});
    });
    lines.push(marker);
    assert.deepEqual(observeStudy('cargo',lines),observed);
    for(const [i,line] of lines.entries()){
        assert.throws(()=>observeStudy('cargo',lines.filter((_,k)=>k!==i)));
        assert.throws(()=>observeStudy('cargo',[line,...lines]));
    }
    [lines[2],lines[3]]=[lines[3],lines[2]];
    assert.throws(()=>observeStudy('cargo',lines));
});

test('custom styles include exact event order, six stages and sixty-frame health',()=>{
    const p=recorded('customstyles');
    assert.deepEqual(verifyStudy(p),{stages:6,fields:234});
    const {layout,...styles}=p.comparison.observed;
    const lines=['Dimensions | '+JSON.stringify(layout),'Palette | '+JSON.stringify(styles),p.comparison.marker];
    assert.deepEqual(observeStudy(p.label,lines),p.comparison.observed);
    for(const [i,line] of lines.entries()){
        assert.throws(()=>observeStudy(p.label,lines.filter((_,k)=>k!==i)));
        assert.throws(()=>observeStudy(p.label,[line,...lines]));
    }
    for(let i=0;i<144;i++){
        const changed=change(p.comparison.observed,o=>o.layout[i]++);
        assert.throws(()=>compareStudy(p.label,captured(p.label),changed));
    }
    for(const edit of [
        q=>q.comparison.observed.events=q.comparison.observed.events.replace('-+','+-'),
        q=>q.comparison.observed.samples=q.comparison.observed.samples.replace('Planet','Comet'),
        q=>q.comparison.sources['Runtime/PaletteTrial.cs']='',
        q=>q.checkpoints=q.checkpoints.filter(l=>!l.startsWith('60 frames')),
        q=>q.comparison.result.fields++
    ])assert.throws(()=>verifyStudy(change(p,edit)));
});

test('Enamel checks material updates and individual lit, unlit and cutout pixels against Unity',()=>{
    const p=recorded('enamel'),result=verifyStudy(p);
    assert.equal(result.pixels,42);
    const u=captured('enamel');
    for(let n=0;n<42;n++)for(let c=0;c<3;c++){
        const wrong=change({snapshots:u.snapshots},q=>q.snapshots[Math.floor(n/14)].pixels[n%14][c]^=16);
        assert.throws(()=>compareStudy(p.label,u,wrong));
    }
    for(const edit of [
        q=>q.comparison.observed.snapshots[2].frame--,
        q=>q.comparison.observed.snapshots[1].checks--,
        q=>q.comparison.observed.snapshots[0].pixels.pop(),
        q=>q.packageBytes=25_000_001,
        q=>q.comparison.sources['Fixtures/Surface Studies/Clay.shadergraph']=''
    ])assert.throws(()=>verifyStudy(change(p,edit)));
});
