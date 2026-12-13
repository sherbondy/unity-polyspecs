import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/terrain';
const ref=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
const {v}=polyMath();

test('TilemapCollider2D matches 1,120 Unity point queries after grid, sprite and matrix edits',()=>{
    for(const hz of [15,24,30,60,72,90,120]){
        const app=play(path),p=app.script('TerrainProbe');
        app.tick(3,1/hz);
        for(const [key,value] of Object.entries(ref)){
            if(key==='rows')assert.deepEqual(Array.from(p.rows),value,'grid, hex, isometric and Z-as-Y at '+hz);
            else {assert.equal(value,4);assert.equal(p[key],value,key)}
        }
        assert.equal(p.complete,4);
        assert.ok(app.state.doc.sprites.some(r=>r.collision.some(x=>x.length!==8)||r.collision.length>1));
    }
});

test('Tile batches preserve old contacts until the flush and only rebuild dirty chunks',()=>{
    const app=play(path),p=app.script('TerrainProbe'),s=app.state;
    app.tick(2);
    const map=p.boards[0],wall=s.component(map.$node,'Tilemaps.TilemapCollider2D');
    const get=name=>s.call(wall.$type,name,wall,[]);
    const set=(name,...args)=>s.call(map.$type,name,map,args);
    const count=()=>s.call('Collider2D','get_shapeCount',wall,[]);
    assert.equal(count(),1);
    set('SetTile',v(65,1),p.floor);
    assert.equal(get('get_hasTilemapChanges'),1);
    assert.equal(count(),1);
    get('ProcessTilemapChanges');
    assert.equal(count(),2);
    const far=map.hulls.get('2:0:0');
    assert.ok(far);
    set('SetTile',v(1),null);
    app.tick();
    assert.equal(count(),1);
    assert.equal(map.hulls.get('2:0:0'),far);
    set('ClearAllTiles');
    assert.equal(count(),1);
    app.tick();
    assert.equal(count(),0);
    assert.equal(map.hulls.size,0);
    assert.equal(get('get_hasTilemapChanges'),0);
});
