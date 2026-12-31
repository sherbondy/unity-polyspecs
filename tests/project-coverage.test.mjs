import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {characterTable,characterGuide,navigationGuide,projectCoverage} from '../tools/project-coverage.mjs';

const report=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
const rigs=['dummy','pilot','teddy'];
const fixtures=[
    ['Reach targets','avatar', r=>r.avatar.stats.endpoints],
    ['IK bone poses','avatar', r=>r.avatar.stats.allBones],
    ['Applied poses','muscle', r=>r.muscles.metrics.bones],
    ['Channels read back','muscle', r=>r.muscles.metrics.channels],
    ['Tilted idle','slope', r=>r.slope.stats.idle],
    ['Tilted stride','slope', r=>r.slope.stats.stride]
];

test('the character comparison accounts for each rig once per metric and keeps endpoints separate',()=>{
    const seen=[];
    const table=characterTable(label=>{seen.push(label);return report(label)});
    assert.equal(new Set(seen).size,9);
    assert.equal(seen.length,9);
    const rows=table.split('\n').slice(2);
    assert.equal(rows.length,fixtures.length);
    for(const [i,[name,group,metric]] of fixtures.entries()){
        const cells=rows[i].split('|').slice(1,-1).map(s=>s.trim().replaceAll(',',''));
        assert.equal(cells.length,5);
        assert.equal(cells[0],name);
        let within=0,total=0;
        for(const [j,rig] of rigs.entries()){
            const label='pkg'+group+rig, measurement=metric(report(label));
            const value=measurement.within+' / '+measurement.tested;
            assert.equal(cells[j+1],'['+value+'](../Validation/simulator/'+label+'.json)');
            within+=measurement.within;
            total+=measurement.tested;
        }
        assert.equal(cells.at(-1),within+' / '+total);
    }
});

test('the current character guide rejects mixed baselines, swapped rigs and unverifiable totals',()=>{
    for(const change of [
        data=>data.unity='6000.2.6f2',
        data=>data.label='pkgavatarpilot',
        data=>data.packageId='dev.polyspecs.tests.pkgavatarteddy',
        data=>data.signatureVerified=false,
        data=>data.avatar.stats.endpoints.tested++,
        data=>data.avatar.stats.allBones.within=-1
    ]){
        assert.throws(()=>characterTable(label=>{
            const data=report(label);
            if(label==='pkgavatardummy')change(data);
            return data;
        }),assert.AssertionError);
    }
});

test('navigation keeps every agent sample and reports slow frames even above 30 fps',()=>{
    const {table,values}=projectCoverage();
    const ids=['gatewidth','deckdrop','bankturn','endlesspath','islandpath','sculptpath',
        'tilemaze','stairpath','cornerpace'];
    const captures=ids.map(id=>report(id).comparison);
    const sum=fn=>captures.reduce((n,r)=>n+fn(r),0);
    assert.equal(values.count,sum(r=>r.count));
    assert.equal(values.pre,sum(r=>r.beforeGoalChange.count));
    assert.equal(values.preNear,sum(r=>r.beforeGoalChange.near));
    assert.equal(values.near,sum(r=>r.near));
    assert.equal(values.status,sum(r=>r.status));
    for(const [i,r] of captures.entries()){
        const row=table.split('\n').find(line=>line.includes('/'+ids[i]+'.json)'));
        assert.ok(row);
        assert.ok(row.endsWith('| '+r.fps.toFixed(1)+' | '+r.p95.toFixed(2)+' ms | '+r.late+' / '+r.frames+' |'));
        assert.ok(row.includes('| '+r.near+' / '+r.count+' |'));
    }
});

test('updating comparison tables is idempotent, preserves surrounding prose and rejects conflicting markers',()=>{
    for(const [update,table] of [[characterGuide,characterTable()],[navigationGuide,projectCoverage().table]]){
        const prefix='## Measurements\n\n',suffix='\n\n## More\n\nSee also.\n';
        const expected=prefix+table+suffix;
        const stale=expected.replace('](../Validation/simulator/','](unused/');
        assert.notEqual(stale,expected);
        assert.equal(update(stale,table),expected);
        assert.equal(update(expected,table),expected);
        assert.throws(()=>update(expected+expected,table),assert.AssertionError);
        assert.throws(()=>update(prefix+suffix,table),assert.AssertionError);
    }
});
