import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkRows,verifySamples} from '../tools/sample-checks.mjs';
const read=()=>JSON.parse(readFileSync('Validation/sample-audits.json','utf8'));

test('the six XR scenes and nine 2D scenes use the current SDK and contain no new compile failures',()=>{
    const game=read();
    verifySamples(game);
    const xr=game.rows.filter(x=>x.sample.startsWith('XR '));
    checkRows(xr,true);
    assert.throws(()=>checkRows(xr.slice(1),true));
    assert.throws(()=>checkRows([xr[0],...xr.slice(0,-1)],true));
    game.bindings='0'.repeat(64);
    assert.throws(()=>verifySamples(game));
});

test('a repaired scene cannot compensate for a newly broken one',()=>{
    const {rows}=read(),outdoor=rows.find(x=>x.scene==='Farm_Outdoor'),input=rows.find(x=>x.scene==='Spatial Keyboard');
    outdoor.missing=0;outdoor.errors=0;outdoor.failures={};delete outdoor.diagnostics.PS200;
    checkRows(rows);
    input.errors=1;input.failures={PS210:1};input.diagnostics.PS210=1;
    assert.throws(()=>checkRows(rows),/Spatial Keyboard/);
    input.errors=0;input.failures={};delete input.diagnostics.PS210;
    outdoor.missing=1;outdoor.errors=1;outdoor.failures={PS210:1};outdoor.diagnostics.PS210=1;
    assert.throws(()=>checkRows(rows),/Farm_Outdoor/);
});
