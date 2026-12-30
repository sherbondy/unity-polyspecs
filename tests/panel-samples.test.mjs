import test from 'node:test';
import assert from 'node:assert/strict';
import {panelSamples,swatches} from '../docs/panel-filters.mjs';

test('Filter samples use both recorded images at every measured point',()=>{
    const {columns,lines,runs}=panelSamples();
    assert.equal(columns.length,30);
    assert.equal(lines.length,13);
    assert.deepEqual(runs.map(x=>x.rows.length),[15,14]);
    for(const {rows} of runs){
        assert.equal(rows[0].images[0],rows[0].images[1]);
        for(const row of rows){
            for(const image of row.images)assert.equal(Buffer.from(image,'base64').length,30*13*4);
        }
        assert.equal(rows.at(-1).images[0],rows.at(-1).images[1]);
    }
});

test('Comparison omits settings and rectangles, preserves alpha and rejects gaps outside the grid',()=>{
    const a=[1,1,1,0,45,56,78,129,12,8,100,64,8,8,40,44];
    const b=a.slice();
    b[7]=127;
    const take=(peak,missed)=>swatches([{stage:'Custom',count:16,peak,missed}],[a,b],1,4);
    const [row]=take(2,1);
    assert.deepEqual(row.images.map(raw=>[...Buffer.from(raw,'base64')]),[[45,56,78,129],[45,56,78,127]]);
    assert.throws(()=>take(1,1));
    b[9]=11;
    assert.throws(()=>take(3,2));
    b[7]=128.5;
    assert.throws(()=>take(.5,1));
    b[7]=323;
    assert.throws(()=>take(194,1));
});
