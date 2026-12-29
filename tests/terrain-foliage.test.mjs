import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample,polyMath} from '../tools/runtime.mjs';

const {v,v2,color}=polyMath();

function garden(init=()=>{}){
    const build=loadExample('../Validation/Fixtures/highland');
    build.doc.foliage=true;
    init(build.doc.terrainData[0],build.doc);
    const a=play('',new Map(),{},build);
    const s=a.state,p=a.script('HighlandProbe'),t=p.data;
    const call=(name,...args)=>s.call('TerrainData',name,t,args);
    const show=(name,...args)=>s.call('Terrain',name,p.tile,args);
    const proto=(type='TreePrototype',...args)=>s.call(type,'.ctor',null,args);
    const density=(w,h)=>s.rectArrays.access('.ctor',null,[h,w],0,0);
    const forest=s.terrain.foliage;
    const render=()=>forest.present(null);
    function plant(){
        const ref=proto();
        const root=s.makeNode({name:'Oak',layer:1,shapes:[{kind:'BoxCollider',size:[1,2,1],center:[0,1,0]}]});
        root.prefab=true;
        root.kind='MeshRenderer';root.parts=[{mesh:'oak',color:color()}];
        root.visible=true;
        ref.prefab=root.components.GameObject;
        call('set_treePrototypes',[ref]);
        return ref;
    }
    function blade(){
        const ref=proto('DetailPrototype');
        ref.prototypeTexture={$type:'Texture2D',id:'grass'};
        ref.useDensityScaling=true;
        call('set_detailPrototypes',[ref]);
        call('SetDetailResolution',32,8);
        return ref;
    }
    return {s,p,t,call,show,proto,density,render,forest,plant,blade};
}

test('Placed, snapped and appended trees keep separate value types, positions and authored colors',()=>{
    const {s,plant,t,call,show,render}=garden();
    const ref=plant();
    const item=s.zero('TreeInstance');
    Object.assign(item,{position:v(.25,.15,.75),rotation:Math.PI/2,widthScale:.8,heightScale:1.3,color:color(64,128,255,255)});
    call('SetTreeInstances',[item],true);
    const tree=call('GetTreeInstance',0);
    const h=call('GetInterpolatedHeight',.25,.75);
    assert.equal(tree.position.y,h/t.size.y);
    assert.equal(item.position.y,.15);
    assert.equal(call('get_treePrototypes')[0].prefab,ref.prefab);
    const list=render();
    assert.equal(list.length,1);
    assert.equal(list[0].name,'Oak');
    assert.equal(list[0].p.x,-2);
    assert.equal(list[0].p.z,1.5);
    assert.equal(list[0].p.y,.75+h);
    assert.equal(list[0].parts[0].color.g,128/255);
    const bad=call('get_treeInstances')[0];
    bad.position.x=.33;
    assert.throws(()=>call('SetTreeInstance',0,bad));
    assert.equal(call('GetTreeInstance',0).position.x,.25);
    tree.heightScale=1.55;
    call('SetTreeInstance',0,tree);
    assert.equal(render()[0].s.y,1.55);
    show('AddTreeInstance',item);
    assert.equal(call('get_treeInstanceCount'),2);
    const clone=s.terrain.clone(t);
    call('set_treeInstances',[]);
    assert.equal(render().length,0);
    assert.equal(s.call('TerrainData','get_treeInstanceCount',clone,[]),2);
    assert.equal(s.call('TerrainData','GetTreeInstance',clone,[1]).position.y,.15);
});

test('TerrainCollider owns vegetation hits without exposing a synthetic child or conflating visibility and collision',()=>{
    const {s,p,call,show,plant,render}=garden();
    plant();
    const t=s.zero('TreeInstance');
    Object.assign(t,{position:v(.25,.8,.75),widthScale:.5,heightScale:1});
    const original=s.childNodes(p.tile.$node).length;
    call('set_treeInstances',[t]);
    const hit=()=>s.physics.raycast({origin:v(-2,9,1.5),direction:v(0,-1,0)},10,1<<28);
    const a=hit();
    assert.equal(a.collider,p.ground);
    assert.equal(a.point.y,.75+.8*call('get_size').y+2);
    assert.equal(render().length,1);
    show('set_drawTreesAndFoliage',0);
    assert.equal(render().length,0);
    assert.equal(hit().point.y,a.point.y);
    assert.equal(s.childNodes(p.tile.$node).length,original);
    call('set_treeInstances',[]);
    assert(hit().point.y<a.point.y-1);
});

test('Density writes and reads on non-square regions cross patch boundaries without touching other layers',()=>{
    const {s,t,call,blade,proto,density}=garden();
    const a=blade(),b=proto('DetailPrototype',a);
    a.maxHeight=17;
    call('set_detailPrototypes',[a,b]);
    assert.equal(call('get_detailPrototypes')[1].maxHeight,2);
    const field=density(5,3);
    for(let i=0;i<field.length;i++)field[i]=i+1;
    call('SetDetailLayer',7,6,1,field);
    assert.deepEqual([...call('GetDetailLayer',7,6,5,3,1)],[...field]);
    assert.deepEqual([...call('GetDetailLayer',v2(7,6),v2(5,3),1)],[...field]);
    assert.deepEqual([...call('GetSupportedLayers',0,0,7,6)],[]);
    assert.deepEqual([...call('GetSupportedLayers',v2(0,0),v2(8,8))],[1]);
    assert.equal(t.grove.patches[1].cells.size,4);
    const clone=s.terrain.clone(t);
    field.fill(0);call('SetDetailLayer',v2(7,6),1,field);
    assert.deepEqual([...call('GetSupportedLayers',0,0,32,32)],[]);
    assert.equal(s.call('TerrainData','GetDetailLayer',clone,[11,8,1,1,1])[0],15);
    call('RemoveDetailPrototype',0);
    const unchanged=call('get_detailPrototypes');
    assert.equal(unchanged.length,2);
    call('set_detailPrototypes',unchanged.slice(0,1));
    assert.equal(call('get_detailPrototypes').length,1);
    assert.throws(()=>call('SetDetailLayer',31,31,0,field));
    assert.throws(()=>call('GetDetailLayer',0,0,1,1,1));
});

test('Grass uses bounded patch geometry and deterministic placement after density edits',()=>{
    const {s,p,call,show,blade,density,render}=garden();
    blade();
    call('SetDetailScatterMode',1); // InstanceCountMode
    const a=density(2,2);a[0]=3;a[3]=2;
    call('SetDetailLayer',2,3,0,a);
    const ref={$ref:true,owner:{},key:'bounds'};
    const points=()=>call('ComputeDetailInstanceTransforms',0,0,0,1,ref);
    const first=points();
    assert.equal(first.length,5);
    assert(ref.owner.bounds.size.x>0);
    assert.equal(render().length,1);
    const mesh=render()[0].drawMesh.mesh;
    assert.equal(mesh.vertexCount,40);
    assert.equal(s.meshes.draws(render()[0]).length,1);
    const x=first[0].posX;first[0].posX=15;
    assert.equal(points()[0].posX,x);
    show('set_detailObjectDensity',0);
    assert.equal(render().length,0);
    assert(mesh.$dead);
    show('set_detailObjectDensity',1);
    call('SetDetailLayer',2,3,0,a);
    assert.equal(points()[0].posX,x);
    const next=render()[0].drawMesh.mesh;
    s.terrain.release(p.tile);
    assert.equal(render().length,0);
    assert(next.$dead);
});

test('Imported scatter retains Unity coordinates and bounds until the patch changes',()=>{
    const {call,render,density}=garden(r=>{
        const transforms=Buffer.alloc(24);
        [.3,.25,.6,1,2,1.25].forEach((v,i)=>transforms.writeFloatLE(v,i*4));
        const bytes=Buffer.alloc(64);bytes[0]=1;
        r.details=8;r.patch=8;
        r.detailModels=[{prototype:null,prototypeTexture:'garden',healthyColor:[1,1,1,1],dryColor:[.1,.1,.1,1],
            patches:[[0,bytes.toString('base64'),transforms.toString('base64'),[1,2,3],[4,5,6]]]}];
    });
    const ref={$ref:true,owner:{},key:'box'};
    const points=()=>call('ComputeDetailInstanceTransforms',0,0,0,1,ref);
    assert.equal(points()[0].rotationY,1.25);
    assert.equal(ref.owner.box.size.y,5);
    assert.equal(render()[0].p.y,1);
    call('SetDetailLayer',0,0,0,density(1,1));
    assert.equal(points().length,0);
    assert.equal(render().length,0);
});

test('Coverage density and instance counts use independent ranges and reset on mode changes',()=>{
    const {call,blade,density}=garden();
    blade();
    const a=density(3,1);
    a[0]=17;a[1]=255;a[2]=272;
    const read=()=>[...call('GetDetailLayer',0,0,3,1,0)];
    assert.equal(call('get_detailScatterMode'),0);
    assert.equal(call('get_maxDetailScatterPerRes'),255);
    call('SetDetailLayer',0,0,0,a);
    assert.deepEqual(read(),[17,255,255]);
    call('SetDetailScatterMode',1);
    assert.equal(call('get_maxDetailScatterPerRes'),16);
    assert.deepEqual(read(),[0,0,0]);
    call('SetDetailLayer',0,0,0,a);
    assert.deepEqual(read(),[16,16,16]);
    call('SetDetailScatterMode',1);
    assert.deepEqual(read(),[16,16,16]);
    call('SetDetailScatterMode',0);
    assert.equal(call('get_maxDetailScatterPerRes'),255);
    assert.deepEqual(read(),[0,0,0]);
});

test('Quality levels control rendered detail density and tree range without rewriting authored values',()=>{
    const {s,t,plant,call,show,blade,density,forest}=garden((_,doc)=>{
        doc.host={...doc.host,quality:{index:0,levels:[{terrainQualityOverrides:0},{
            terrainQualityOverrides:28,terrainDetailDensityScale:0,terrainTreeDistance:0,terrainDetailDistance:0}]}};
    });
    plant();
    const item=s.zero('TreeInstance');
    Object.assign(item,{position:v(.25,.15,.75),widthScale:1,heightScale:1,color:color(255,255,255,255)});
    call('SetTreeInstances',[item],true);
    blade();
    call('SetDetailScatterMode',1);
    const grid=density(1,1);grid[0]=4;
    call('SetDetailLayer',2,3,0,grid);
    show('set_detailObjectDistance',200);
    show('set_treeDistance',300);
    show('set_detailObjectDensity',1);
    const eye=s.makeNode({name:'Eye',p:[0,1,0]});
    const count=()=>forest.present(eye).length;
    const q=(name,...args)=>s.call('QualitySettings',name,null,args);
    assert.equal(count(),2);
    q('SetQualityLevel',1,true);
    assert.equal(count(),0);
    q('set_terrainDetailDensityScale',1);
    assert.equal(count(),0);
    q('set_terrainDetailDistance',200);
    assert.equal(count(),1);
    q('set_terrainQualityOverrides',4);
    assert.equal(count(),2);
    q('set_terrainDetailDensityScale',0);
    assert.equal(count(),1);
    assert.equal(show('get_detailObjectDensity'),1);
    assert.equal(show('get_treeDistance'),300);
    q('SetQualityLevel',0,true);
    assert.equal(count(),2);
});
