import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample} from '../tools/runtime.mjs';

function fixture({linear=false}={}){
    const build=loadExample('../Validation/Fixtures/highland'),{doc}=build;
    const r=doc.terrainData[0],page=Buffer.alloc(2048);
    for(let i=0;i<1024;i++)page[2*i]=255;
    delete r.weights;
    Object.assign(r,{alpha:64,pages:[page.toString('base64')],weightMap:[0,0,0,0]});
    doc.pixels=true;
    doc.terrainPaint={limit:64,linear,colors:{moss:{width:1,height:1,byteCount:4,block:'ink'}}};
    doc.pixelBlocks={ink:Buffer.from([255,0,0,255]).toString('base64')};
    Object.assign(doc.terrainLayers[0],{diffuseTexture:'moss'});
    Object.assign(doc.terrainLayers[1],{diffuseRemapMax:[0,0,1,1]});
    const uploads=[];
    const a=play('',new Map(),{upload:(t,data)=>uploads.push([t.id,!!data])},build);
    const s=a.state,p=a.script('HighlandProbe'),t=p.data;
    const call=(name,...args)=>s.call('TerrainData',name,t,args);
    const field=(l,k,...values)=>s.call('TerrainLayer',k,l,values);
    const brush=(h,w,n=2)=>s.rectArrays.access('.ctor',null,[h,w,n],0,0);
    const at=(x,y)=>Array.from(t.output.data.subarray(4*(y*64+x),4*(y*64+x+1)));
    const flush=()=>s.call('Terrain','Flush',p.tile,[]);
    return {s,p,t,call,field,brush,uploads,at,flush};
}

test('One off-center brush across four identical pages preserves other cells, clones and array order',()=>{
    const {s,t,brush,call}=fixture();
    const before=s.terrain.clone(t),edited=brush(4,3);
    for(let i=0;i<12;i++){edited[i*2]=(255-i)/255;edited[i*2+1]=i/255}
    call('SetAlphamaps',31,29,edited);
    assert.equal(t.edits.size,4);
    assert.equal(t.cache.size,1);
    assert.deepEqual([...call('GetAlphamaps',31,29,3,4)],[...edited]);
    assert.deepEqual([...s.call('TerrainData','GetAlphamaps',before,[32,32,1,1])],[1,0]);
    assert.deepEqual([...call('GetAlphamaps',0,0,1,1)],[1,0]);
    const after=s.terrain.clone(t);
    call('SetAlphamaps',31,29,brush(4,3));
    assert.deepEqual([...s.call('TerrainData','GetAlphamaps',after,[31,29,3,4])],[...edited]);
    assert.equal(before.edits,undefined);
    for(const [x,z,b] of [[-1,0,edited],[62,0,edited],[0,61,edited],[0,1,brush(2,2,3)],[0,2,brush(2,2,1)]]){
        assert.throws(()=>call('SetAlphamaps',x,z,b));
    }
    assert.deepEqual([...call('GetAlphamaps',0,2,1,1)],[1,0]);
});
test('Only dirty colors are replaced, both renderers share one upload, collider stays untouched',()=>{
    const {s,p,t,call,brush,uploads,at,flush}=fixture();
    const other=s.call('Terrain','CreateTerrainGameObject',null,[t]).$node;
    const old=other.shapes[0].cooked,mesh=other.drawMesh.mesh;
    const edit=brush(6,5);
    for(let i=1;i<edit.length;i+=2)edit[i]=1;
    call('SetAlphamaps',2,3,edit);
    call('SetAlphamaps',55,52,edit);
    assert.equal(uploads.length,0);
    s.terrain.paint.finish();flush();
    assert.deepEqual(uploads,[[t.texture,true]]);
    assert.equal(p.tile.$node.parts[0].texture,t.texture);
    assert.equal(other.parts[0].texture,t.texture);
    assert.deepEqual(at(4,5),[0,0,255,255]);
    assert.deepEqual(at(58,56),[0,0,255,255]);
    assert.deepEqual(at(58,9),[255,0,0,255]);
    call('SetAlphamaps',31,31,edit);flush();
    const data=t.output.data.slice();
    call('SetBaseMapDirty');flush();
    assert.deepEqual(t.output.data,data);
    assert.equal(other.shapes[0].cooked,old);
    assert.equal(other.drawMesh.mesh,mesh);
    s.terrain.dispose(t);
    assert.equal(uploads.at(-1)[1],false);
    assert.equal(other.terrain.data,null);
});
test('Layer colors, linear blending and texture ownership survive recoloring and cloning',()=>{
    for(const [linear,half] of [[false,128],[true,188]]){
        const {s,t,call,field,at,flush,brush}=fixture({linear});
        const [left,right]=call('get_terrainLayers'),a=brush(64,64);
        const tex=field(left,'get_diffuseTexture');
        assert.equal(tex.id,'moss');
        assert.equal(s.pixels.readable(tex),false);
        a.fill(.5);call('SetAlphamaps',0,0,a);flush();
        assert.deepEqual(at(12,12),[half,0,half,255]);
        const max=field(right,'get_diffuseRemapMax');
        max.y=1;max.z=0;
        assert.equal(field(right,'get_diffuseRemapMax').y,0);
        field(right,'set_diffuseRemapMax',max);
        max.z=1;flush();
        assert.deepEqual(at(12,12),[half,half,0,255]);
        const copy=s.terrain.clone(t);
        const other=s.call('Terrain','CreateTerrainGameObject',null,[copy]).$node;
        s.terrain.paint.finish();
        assert.notEqual(copy.texture,t.texture);
        assert.deepEqual(copy.output.data,t.output.data);
        s.terrain.dispose(t);
        assert.equal(s.visual.texture(other.parts[0].texture),copy.output);
    }
});
test('Five layers occupy two control textures with stable handles and independent channel edits',()=>{
    const {s,call,field,brush,t}=fixture();
    const a=call('get_terrainLayers');
    for(let i=0;i<3;i++)a.push(field(null,'.ctor'));
    call('set_terrainLayers',a);
    a.pop();
    assert.equal(call('get_alphamapTextureCount'),2);
    const maps=call('get_alphamapTextures');
    assert.equal(maps.length,2);
    assert.equal(call('GetAlphamapTexture',1),maps[1]);
    assert.throws(()=>call('GetAlphamapTexture',2));
    const b=brush(1,1,5);b[0]=.2;b[4]=.8;
    call('SetAlphamaps',32,28,b);
    const i=4*(28*64+32);
    assert.equal(maps[0].data[i],51);
    assert.equal(maps[1].data[i],204);
    maps[1].data[i]=102;
    s.pixels.apply(maps[1],false,false);
    assert.deepEqual([...call('GetAlphamaps',32,28,1,1)],[.2,0,0,0,.4]);
    assert.equal(t.edits.size,1);
    call('set_terrainLayers',a);
    assert.equal(call('get_alphamapTextureCount'),1);
    assert.equal(maps[1].$dead,true);
    assert.deepEqual([...call('GetAlphamaps',32,28,1,1)],[.2,0,0,0]);
});
test('Terrain callbacks visit renderers once and report x,z rectangles through a RectInt',()=>{
    const {s,p,t,brush,call}=fixture();
    const first={},second={},log=[],broadcast=s.broadcast;
    s.broadcast=(fn,args)=>fn===first||fn===second?log.push(args):broadcast(fn,args);
    const on=(key,fn)=>s.call('TerrainCallbacks',key,null,[fn]);
    on('add_heightmapChanged',first);on('add_textureChanged',second);
    const node=s.call('Terrain','CreateTerrainGameObject',null,[t]).$node;
    call('SetHeightsDelayLOD',3,4,s.rectArrays.access('.ctor',null,[2,3],0,0));
    call('SetAlphamaps',5,7,brush(4,2));
    on('remove_textureChanged',second);
    call('SetAlphamaps',6,7,brush(1,2));
    assert.equal(log.length,4);
    assert.equal(log[0][0],p.tile);assert.equal(log[1][0],node.terrain);
    assert.equal(log[2][1],'alphamap');
    const {x,y,width,height}=log[2][2];
    assert.deepEqual([x,y,width,height],[5,7,2,4]);
});
