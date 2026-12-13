import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScreenMapping,decode} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/tiles';
const {v,ar}=polyMath();
test('Exported C# tilemap edits agree with Unity, including lock flags, sparse holes, bounds and asset identity',()=>{
    const ref=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    const app=play(path),s=app.state,probe=app.script('TileProbe');
    const m=probe.map,mesh=k=>decode(s.doc.meshes[k]);
    assert.equal(m.cells.size,30);
    assert.equal(s.tiles.geometry(m,mesh).size,4);
    app.tick();
    for(const [key,value] of Object.entries(ref))
        if(Array.isArray(value))assert(ar(probe[key]).every((n,i)=>Math.abs(n-value[i])<.00001),key);
        else assert.equal(probe[key],value,key);
    const draw=s.tiles.geometry(m,mesh);
    assert.equal(m.cells.size,31);
    const before=new Map(draw);
    const set=(name,...args)=>s.call(m.$type,name,m,args);
    set('SetTile',v(0,0),probe.alternate);
    const after=s.tiles.geometry(m,mesh);
    let changed=0,untouched=0;
    for(const [key,part] of before)if(after.get(key)===part)untouched++;else changed++;
    assert.equal(changed,2);assert.equal(untouched,3);
    assert.equal(m.dirty.size,0);
    set('ClearAllTiles');
    assert.equal(m.cells.size,0);assert.equal(s.tiles.geometry(m,mesh).size,0);
});
test('Game view maps physical rays to bottom-left viewport, clips misses and follows the authored aspect',()=>{
    for(const ratio of [3/4,16/9,1,2.25]){
        const p=polyScreenMapping(ratio);
        assert(Math.abs(p.width/p.height-ratio)<.00001);
        assert.deepEqual({...p.map([0,0,0,0,0,1])},{x:.5,y:.5});
        const hit=p.map([4,-3,5,-p.width*.4-4,p.height*.3+3,p.distance-5]);
        assert(Math.abs(hit.x-.1)<1e-6&&Math.abs(hit.y-.8)<1e-6);
        assert.equal(p.map([0,0,0,0,0,-1]),null);
        assert.equal(p.map([0,0,0,1,0,0]),null);
        assert.equal(p.map([0,0,0,1000,0,1]),null);
    }
});

test('Custom TileBase data replaces design-time sprites and registers cells before Start',()=>{
    const app=play(path),s=app.state,probe=app.script('LaunchProbe');
    assert.equal(probe.count,2);assert.equal(probe.total,7);
    app.tick();
    assert.ok(app.logs.includes('Custom tile startup PASS'));
    const m=probe.$node.tilemap,point=v(4),tile=s.call(m.$type,'GetTile',m,[point]);
    assert.equal(s.call(m.$type,'GetSprite',m,[point]),null);
    s.call(m.$type,'SetTile',m,[v(-2),tile]);
    assert.equal(probe.count,3);assert.equal(probe.total,5);
    s.call(m.$type,'RefreshAllTiles',m,[]);
    assert.equal(probe.count,3);
});
