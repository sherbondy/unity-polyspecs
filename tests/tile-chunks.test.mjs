import assert from 'node:assert/strict';
import test from 'node:test';
import {play,decode,polyMath,polyScene} from '../tools/runtime.mjs';

const {v}=polyMath();
function grid(){
    const app=play('../Validation/Fixtures/tiles');
    app.tick();
    const s=app.state,probe=app.script('TileProbe'),m=probe.map;
    const painter=(name,...args)=>s.call(m.$type,name,m,args);
    const first=painter('GetTile',v()),second=probe.alternate;
    const r=m.$node.components['Tilemaps.TilemapRenderer'];
    const render=(name,...args)=>s.call(r.$type,name,r,args);
    const draw=()=>s.tiles.geometry(m,k=>decode(s.doc.meshes[k]));
    painter('ClearAllTiles');
    return {s,m,painter,render,draw,first,second};
}

test('Tile chunks upload on first use and the least recently visible entry expires first',()=>{
    const {s,m,painter,render,draw,first,second}=grid();
    render('set_chunkSize',v(4,4,1));
    render('set_maxChunkCount',2);
    render('set_maxFrameAge',8);
    for(const x of [-12,0,4,8,16]){
        painter('SetTile',v(x,0),first);
        painter('SetTile',v(x+1,0),second);
    }
    let window=0;
    s.visibility.inside=(_,bounds)=>Math.abs(bounds.center[0]-window)<.8;
    const page=k=>m.pages.get(k+':0:0');
    const loaded=()=>[...m.pages].filter(([,p])=>p.parts).map(([id])=>Number(id.split(':')[0])).sort((a,b)=>a-b);
    assert.equal(draw().size,2);
    assert.deepEqual(loaded(),[0]);
    const before=page(0).parts.map(id=>m.parts.get(id));
    window=1;s.time.frameCount++;draw();
    assert.deepEqual(loaded(),[0,1]);
    window=0;s.time.frameCount++;draw();
    assert(page(0).parts.every((id,i)=>m.parts.get(id)===before[i]));
    window=-3;s.time.frameCount++;draw();
    assert.deepEqual(loaded(),[-3,0]);
    assert.equal(m.expiry,s.time.frameCount+8);
    s.time.frameCount+=7;draw();assert.deepEqual(loaded(),[-3,0]);
    s.time.frameCount++;draw();assert.deepEqual(loaded(),[-3]);
    const old=page(-3).parts.slice();
    render('set_maxChunkCount',0);
    s.visibility.inside=()=>true;
    assert.equal(draw().size,10);
    assert(old.every(id=>m.parts.has(id)));
    s.visibility.inside=()=>false;
    assert.equal(draw().size,0);
    assert.equal(m.cells.size,10);
});

test('Rebuild a changed offscreen region, including moved geometry and manual culling padding',()=>{
    const {s,m,painter,render,draw,first,second}=grid();
    painter('SetTile',v(),first);
    render('set_detectChunkCullingBounds',1);
    render('set_chunkCullingBounds',v(.5,1,.25));
    let visible=false;
    s.visibility.inside=()=>visible;
    assert.equal(draw().size,0);
    const page=()=>m.pages.get('0:0:0');
    const initial=page().bounds;
    const tile=painter('GetTile',v());
    painter('SetTileFlags',v(),0);
    const q=painter('GetTransformMatrix',v());
    q.m03=7;q.m13=2;q.m00=-3;q.m11=4;q.m01=.75;
    painter('SetTransformMatrix',v(),q);
    assert.equal(draw().size,0);
    assert.equal(painter('GetTile',v()),tile);
    assert(page().bounds.center[0]>initial.center[0]+6.99);
    visible=true;
    const part=[...draw().values()][0];
    for(let i=0;i<part.vertices.length;i+=12){
        const p=[part.vertices[i],part.vertices[i+1],-part.vertices[i+2]];
        for(let j=0;j<3;j++){
            const {center,size}=page().bounds;
            assert(Math.abs(p[j]-center[j])+[.5,1,.25][j]<=size[j]/2+.00001);
        }
    }
    visible=false;s.time.frameCount++;draw();
    painter('SetTile',v(),second);draw();
    assert.equal(m.parts.size,0);
    visible=true;assert([...draw().values()][0]!==part);
    render('set_mode',1);s.sorting.update();assert(draw().size);
    assert.equal(m.pages.size,0);
    render('set_mode',2);draw();assert.equal(m.pages.size,1);
    painter('ClearAllTiles');assert.equal(draw().size,0);
    assert.equal(m.pages.size,0);
});

test('Pipelined sort settings follow quality and renderer changes without rewriting Camera fields',()=>{
    const pipeline=axis=>({type:'Rendering.Universal.UniversalRenderPipelineAsset',
        rendererSorting:{index:0,slots:[{mode:3,axis},{mode:0},null]}});
    const s=polyScene({v:1,camera:1,sorting:[[0,'Default',0]],host:{quality:{
        names:['Horizontal','Vertical','Built-in'],index:0,defaultPipeline:-1,
        pipelines:[pipeline([1,0,0]),pipeline([0,1,0])],
        levels:[{pipeline:0},{pipeline:1},{pipeline:-1}]
    }},nodes:[
        {id:1,camera:true,p:[0,0,-10],projection:{sortMode:3,sortAxis:[-1,0,0],ortho:true}},
        {id:2,p:[1,0,1],kind:'SpriteRenderer',parts:[]},
        {id:3,p:[0,1,0],kind:'SpriteRenderer',parts:[]}
    ]},[]);
    const camera=s.map[1],order=()=>{s.sorting.update();return s.map[2].drawOrder<s.map[3].drawOrder};
    const level=i=>s.call('QualitySettings','SetQualityLevel',null,[i]);
    assert(order());
    level(1);assert(!order());
    camera.universal={rendererIndex:1};assert(order());
    camera.universal.rendererIndex=2;assert(!order());
    camera.universal.rendererIndex=12;assert(!order());
    level(0);assert(order());
    level(2);assert(!order());
    assert.deepEqual(Array.from(camera.projection.sortAxis),[-1,0,0]);
});
