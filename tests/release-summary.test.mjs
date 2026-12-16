import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {checkSummary,releaseSummary} from '../tools/release-summary.mjs';

const load=p=>JSON.parse(readFileSync(p,'utf8'));
test('the release note retains all the original scenes and both Unity baselines',()=>{
    checkSummary();
    const version=load('Playground/Packages/com.polyspecs.bridge/package.json').version;
    const parity=load('Validation/parity.json'),samples=load('Validation/package-survey.json');
    const text=releaseSummary(version,parity,samples);
    for(const row of Object.values(parity.groups).flat())
        assert.equal(text.includes('- '+row.name+'\n'),!parity.releases[version].passed.includes(row.id));
    const duplicate=structuredClone(parity),first=Object.keys(duplicate.groups)[0];
    duplicate.groups[first].push(duplicate.groups[first][0]);
    assert.throws(()=>releaseSummary(version,duplicate,samples));
    for(const t of [samples.totals,samples.player.totals]){
        assert(text.includes(t.matched+' / 84 ('+t.percent+'%)'));
    }
    for(const change of [
        v=>v.rows.splice(v.rows.findIndex(row=>row.blocked),1),
        v=>v.player.rows.splice(v.player.rows.findIndex(row=>row.unavailable),1),
        v=>v.player.totals.matched++,
        v=>v.totals.observations++,
        v=>v.version='0.0.0'
    ]){
        const value=structuredClone(samples);
        change(value);
        assert.throws(()=>releaseSummary(version,parity,value));
    }
    parity.releases[version].score+=2.5;
    assert.throws(()=>releaseSummary(version,parity,samples));
});
