import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifyMenus} from '../tools/menu-measures.mjs';

const sample=()=>JSON.parse(read('Validation/simulator/menus.json','utf8'));
test('race results match Unity, including all team positions through four reads',()=>{
    assert.equal(verifyMenus(sample()),100);
});
test('a changed Lens observation or a different UXML asset invalidates the comparison',()=>{
    const x=sample();x.menu.lens[152]++;
    assert.throws(()=>verifyMenus(x),assert.AssertionError);
    const y=sample();y.menu.layout='0'.repeat(64);
    assert.throws(()=>verifyMenus(y),assert.AssertionError);
});
test('the same incorrect order on both platforms still fails',()=>{
    const x=sample(),r=x.menu,b=Buffer.from(r.desktop,'base64');
    r.lens[85]=r.lens[84];b.writeInt32LE(r.lens[85],85*4);
    r.desktop=b.toString('base64');
    r.desktopSha256=createHash('sha256').update(b).digest('hex');
    assert.throws(()=>verifyMenus(x),/team order/);
});
