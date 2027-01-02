import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample,polyMath} from '../tools/runtime.mjs';

const {v,q,color}=polyMath();
function fixture(){
    const build=loadExample('../Validation/Fixtures/highland'),{doc}=build;
    const r=doc.terrainData[0],page=Buffer.alloc(2048);
    for(let i=0;i<1024;i++)page[2*i]=255;
    delete r.weights;
    Object.assign(r,{alpha:64,pages:[page.toString('base64')],weightMap:[0,0,0,0]});
    doc.pixels=true;doc.foliage=true;
    doc.terrainPaint={limit:64,linear:false,colors:{moss:{width:1,height:1,byteCount:4,block:'ink'}}};
    doc.pixelBlocks={ink:Buffer.from([255,0,0,255]).toString('base64')};
    Object.assign(doc.terrainLayers[0],{diffuseTexture:'moss'});
    const a=play('',new Map(),{upload(){}},build),p=a.script('HighlandProbe'),s=a.state;
    const tile=p.tile,n=tile.$node,t=p.data;
    const at=(x,name,...args)=>s.call('Terrain',name,x,args);
    const call=(name,...args)=>at(tile,name,...args);
    const block=()=>s.call('MaterialPropertyBlock','.ctor',null,[]);
    const prop=(b,key,...args)=>s.call('MaterialPropertyBlock',key,b,args);
    return {s,t,tile,n,at,call,block,prop};
}

test('Terrain copies and clears a splat block, preserving its values across repaints and surface rebuilds',()=>{
    const {s,t,n,call,prop,block}=fixture();
    const b=block();
    prop(b,'SetFloat','_Rate',7);
    call('GetSplatMaterialPropertyBlock',b);
    assert.equal(prop(b,'get_isEmpty'),1);
    const ink=color(.8,.3,.2,1);
    prop(b,'SetColor','_Color',ink);
    prop(b,'SetFloat','_Rate',3);
    prop(b,'SetFloat','_Smoothness',.75);
    call('SetSplatMaterialPropertyBlock',b);
    prop(b,'SetFloat','_Rate',42);
    prop(b,'SetVector','_Other',q(1,1,1,1));
    call('GetSplatMaterialPropertyBlock',b);
    assert.equal(prop(b,'GetFloat','_Rate'),3);
    assert.equal(prop(b,'GetVector','_Other').w,0);
    assert.ok(Math.abs(n.parts[0].color.g-.3)<1e-6);
    assert.equal(n.parts[0].roughness,.25);
    assert.throws(()=>call('GetSplatMaterialPropertyBlock',null),e=>e.$type==='System.ArgumentNullException');
    s.call('TerrainData','SetBaseMapDirty',t,[]);
    call('Flush');
    assert.equal(n.parts[0].texture,t.output.id);
    call('set_terrainData',null);
    call('set_terrainData',t);
    assert.equal(n.parts[0].roughness,.25);
    assert.ok(Math.abs(n.parts[0].color.g-.3)<1e-6);
    call('SetSplatMaterialPropertyBlock',null);
    call('GetSplatMaterialPropertyBlock',b);
    assert.equal(prop(b,'get_isEmpty'),1);
    assert.equal(n.parts[0].color.g,1);
    assert.equal(n.parts[0].roughness,.8);
    assert.equal(n.parts[0].texture,t.output.id);
});

test('Two terrain tiles share one material while keeping their own block, page and render state',()=>{
    const {s,t,n,tile,at,call,block,prop}=fixture();
    const other=at(null,'CreateTerrainGameObject',t).$node.terrain;
    const m=s.visual.asset({name:'Shared',lit:true,color:[.1,.2,.3,1],metallic:.5,roughness:.6});
    call('set_materialTemplate',m);
    at(other,'set_materialTemplate',m);
    assert.equal(call('get_materialTemplate'),m);
    assert.equal(m.users.size,2);
    const b=block();
    prop(b,'SetColor','_Color',color(.9,.6,.3,1));
    call('SetSplatMaterialPropertyBlock',b);
    s.call('Material','set_color',m,[color(.3,.4,.5,1)]);
    assert.ok(Math.abs(n.parts[0].color.g-.6)<1e-6);
    assert.ok(Math.abs(other.$node.parts[0].color.g-.4)<1e-6);
    const privateData=s.terrain.clone(t);
    call('set_terrainData',privateData);
    s.call('TerrainData','SetBaseMapDirty',privateData,[]);
    assert.equal(m.users.size,2);
    call('Flush');
    at(other,'Flush');
    assert.notEqual(n.parts[0].texture,other.$node.parts[0].texture);
    const go=s.call('Object','Instantiate',null,[tile.$node.components.GameObject]);
    const copy=go.$node.terrain;
    assert.equal(at(copy,'get_materialTemplate'),m);
    at(copy,'GetSplatMaterialPropertyBlock',b);
    assert.ok(Math.abs(prop(b,'GetColor','_Color').g-.6)<1e-6);
    at(copy,'SetSplatMaterialPropertyBlock',null);
    assert.ok(Math.abs(copy.$node.parts[0].color.g-.4)<1e-6);
    call('set_materialTemplate',null);
    assert.equal(call('get_materialTemplate'),null);
    assert.equal(m.users.size,2);
});

test('Terrain and mesh draws share lightmap, layer and shadow state without sharing it between tiles',()=>{
    const {n,call}=fixture();
    assert.equal(call('get_shadowCastingMode'),2);
    assert.equal(call('get_reflectionProbeUsage'),1);
    assert.equal(call('get_renderingLayerMask'),1);
    assert.equal(call('get_lightmapIndex'),-1);
    assert.equal(call('get_lightmapScaleOffset').x,1);
    call('set_shadowCastingMode',3);
    call('set_reflectionProbeUsage',0);
    call('set_renderingLayerMask',0x80000005);
    call('set_lightmapIndex',3);
    call('set_realtimeLightmapIndex',65534);
    const st=q(.25,.5,.75,1);
    call('set_lightmapScaleOffset',st);
    assert.equal(n.renderingLayerMask,0x80000005);
    assert.equal(n.renderFlags[0],3);
    assert.equal(n.renderFlags[4],0);
    assert.equal(n.lightmapIndex,3);
    assert.equal(call('get_realtimeLightmapIndex'),65534);
    assert.equal(n.lightmapST[2],.75);
    assert.equal(call('get_lightmapScaleOffset').y,.5);
    call('set_lightmapIndex',65535);
    call('set_realtimeLightmapIndex',-2);
    assert.equal(call('get_lightmapIndex'),-1);
    assert.equal(call('get_realtimeLightmapIndex'),-1);
    for(const [key,val,expected] of [['heightmapPixelError',-2,-2],['heightmapMaximumLOD',-2,0],
        ['detailObjectDensity',3,1],['detailObjectDensity',-2,0],['detailObjectDistance',501,501],
        ['treeLODBiasMultiplier',-.25,.001],['treeLODBiasMultiplier',18,18],['ignoreQualitySettings',1,1]]){
        call('set_'+key,val);
        assert.equal(call('get_'+key),expected,key);
    }
});

test('Tree prototype LOD groups pick levels per tile, view, quality bias and forced selection',()=>{
    const build=loadExample('../Validation/Fixtures/highland'),{doc}=build;
    doc.foliage=true;doc.lodGroups=true;
    doc.host={quality:{index:0,levels:[{lodBias:1,maximumLODLevel:0}]}};
    const mesh={kind:'MeshRenderer',prefab:true,bounds:{center:[0,0,0],size:[2,2,2]},parts:[{color:[1,1,1,1]}],visible:true};
    doc.nodes.push(
        {id:101,name:'Oak',prefab:true,lod:{point:[0,0,0],size:2,levels:[
            {height:.2,ids:[102]},{height:.02,ids:[103]}]}},
        {...mesh,id:102,parent:101,name:'Crown',layer:7},
        {...mesh,id:103,parent:101,name:'Distant',layer:8}
    );
    const a=play('',new Map(),{},build),p=a.script('HighlandProbe'),s=a.state;
    const forest=s.terrain.foliage,root=s.map[101];
    const proto=s.call('TreePrototype','.ctor',null,[]);
    proto.prefab=root.components.GameObject;
    const edit=(k,...args)=>s.call('TerrainData',k,p.data,args);
    const set=(k,val)=>s.call('Terrain','set_'+k,p.tile,[val]);
    edit('set_treePrototypes',[proto]);
    const tree=(x,scale)=>Object.assign(s.zero('TreeInstance'),{position:v(x,0,.5),widthScale:scale,heightScale:scale});
    edit('SetTreeInstances',[tree(.25,1),tree(.75,.25)],false);
    let list=forest.present(null);
    const main={eye:v(-2,.75,-2),image:{fov:Math.PI/2}};
    const view={used:true,node:null,maskBit:8,pose:{p:v(-2,.75,-20)},image:{fov:Math.PI/2}};
    const visible=bit=>list.filter(n=>!(n.levelMask&bit)).map(n=>n.name).join(',');
    const prepare=()=>s.levels.prepare(main,[view]);
    assert.equal(list.length,4);
    assert.ok(list.every(n=>n.levelOwner&&n.levelOwner!==root.lod));
    assert.notEqual(list[0].levelOwner,list[2].levelOwner);
    assert.ok(list.every(n=>n.layer===p.tile.$node.layer));
    prepare();
    assert.equal(visible(512),'Crown,Distant');
    assert.equal(visible(8),'Distant');
    set('treeLODBiasMultiplier',5);set('preserveTreePrototypeLayers',true);
    list=forest.present(null);
    assert.equal(list.map(n=>n.layer).join(','),'7,8,7,8');
    prepare();
    assert.equal(visible(8),'Crown,Distant');
    s.call('LODGroup','ForceLOD',root.lod,[1]);
    prepare();
    assert.equal(visible(512),'Distant,Distant');
    s.call('LODGroup','ForceLOD',root.lod,[-1]);
    const initial=list[0].levelOwner;
    const source=s.call('LODGroup','GetLODs',root.lod,[]);
    const rows=source.map(row=>({...row,renderers:row.renderers.slice()}));
    [rows[0].renderers,rows[1].renderers]=[rows[1].renderers,rows[0].renderers];
    s.call('LODGroup','SetLODs',root.lod,[rows]);
    list=forest.present(null);
    prepare();
    assert.equal(visible(512),'Distant,Distant');
    assert.equal(initial.links.size,0);
    s.call('LODGroup','SetLODs',root.lod,[source]);
    list=forest.present(null);
    prepare();
    assert.equal(visible(512),'Crown,Crown');
    const old=list[0].levelOwner;
    edit('SetTreeInstances',[tree(.25,1)],false);
    list=forest.present(null);
    prepare();
    assert.equal(visible(512),'Crown');
    assert.equal(old.links.size,0);
    assert.equal(root.lod.links.size,2);
});

function patchTile(side=33){
    const f=fixture(),{s,n,tile,call}=f;
    const t=s.call('TerrainData','.ctor',null,[]);
    call('set_terrainData',t);
    const data=(name,...args)=>s.call('TerrainData',name,t,args);
    data('set_heightmapResolution',side);
    data('set_size',v(10,5,10));
    const map=(n,at)=>{
        const m=s.rectArrays.access('.ctor',null,[n,n],0,0);
        for(let z=0;z<n;z++)for(let x=0;x<n;x++)m[z*n+x]=at(x,z);
        return m;
    };
    const prepare=(height=1000,size=40)=>{
        s.terrain.patches.prepare({eye:v(0,0,-1),image:{ortho:true,size},height});
        return n.drawMesh.mesh;
    };
    return {...f,t,data,map,prepare};
}

test('Patch error responds to delayed edits and independent render overrides without changing physics height',()=>{
    const {t,s,n,call,data,map,prepare}=patchTile();
    assert.equal(prepare().vertexCount,289);
    assert.deepEqual(Array.from(data('GetMaximumHeightError')),[0,0,0,0,0]);
    const changes=map(1,()=>1);
    data('SetHeightsDelayLOD',3,5,changes);
    assert.equal(data('GetMaximumHeightError')[4],Infinity);
    data('SyncHeightmap');
    const real=data('GetMaximumHeightError');
    assert.equal(real[4],1);
    assert.equal(prepare().vertexCount,1089);
    const extents=data('GetPatchMinMaxHeights');
    assert.deepEqual(Array.from(extents,e=>e.m_max),[1,0,0,0,1]);
    extents[4].m_max=0;
    data('OverrideMinMaxPatchHeights',extents);
    assert.equal(data('GetPatchMinMaxHeights')[4].m_max,1);
    data('OverrideMaximumHeightError',real.fill(0));
    assert.equal(data('GetMaximumHeightError')[4],1);
    const simplified=prepare();
    assert.equal(simplified.vertexCount,289);
    assert.equal(prepare(),simplified);
    assert.equal(data('GetHeight',3,5),5);
    real[4]=1;
    data('OverrideMaximumHeightError',real);
    real[4]=0;
    assert.equal(prepare().vertexCount,1089);
    assert.equal(prepare(1).vertexCount,289);
    call('set_heightmapMinimumLODSimplification',3);
    assert.equal(call('get_heightmapMinimumLODSimplification'),1);
    call('set_heightmapMaximumLOD',2);
    assert.equal(call('get_heightmapMaximumLOD'),0);
    assert.equal(prepare(1).vertexCount,1089);
    call('set_heightmapMinimumLODSimplification',0);
    call('set_heightmapMaximumLOD',1);
    assert.equal(prepare().vertexCount,289);
    call('set_terrainData',null);
    assert.equal(!!n.drawMesh?.mesh,false);
});

test('Adaptive terrain stitches unequal patches, keeps a hole in a flat field and respects the per-tile budget',()=>{
    const {s,tile,data,map,prepare}=patchTile(65);
    const spike=map(1,()=>1);
    data('SetHeights',5,5,spike);
    const mesh=prepare();
    assert.equal(tile.patchPlan.leaves.length,7);
    assert.equal(new Set(tile.patchPlan.leaves.map(p=>p.k)).size,7);
    for(const i of mesh.parts[0].indices)assert.ok(i>=0&&i<mesh.vertexCount);
    assert.equal(new Set(mesh.vertices.map(p=>p.x+','+p.z)).size,mesh.vertexCount);
    data('SetHeights',5,5,map(1,()=>0));
    assert.equal(prepare().vertexCount,289);
    data('SetHoles',5,5,map(1,()=>false));
    prepare();
    assert.equal(tile.patchPlan.leaves.length,7);
    assert.equal(tile.$node.drawMesh.mesh.parts[0].indices.length,6*(7*256-1));
    data('SetHoles',5,5,map(1,()=>true));
    assert.equal(prepare().vertexCount,289);
    data('set_heightmapResolution',257);
    data('SetHeights',0,0,map(257,(x,z)=>((x*13+z*37)%109)/109));
    assert.ok(prepare().vertexCount<=64*17*17);
    assert.equal(tile.patchPlan.leaves.length,64);
});

test('The detailed side of a tile boundary follows its coarse neighbor only while the link is active',()=>{
    const {s,tile,t,at,call,map,data,prepare}=patchTile(65);
    const borders=map(65,(x,z)=>z%4===1&&(x===64||x===0)?1:0);
    data('SetHeights',0,0,borders);
    const g=at(null,'CreateTerrainGameObject',t);
    const adj=g.$node.terrain;
    at(adj,'set_heightmapMaximumLOD',2);
    call('set_heightmapMinimumLODSimplification',2);
    const ridge=()=>prepare().vertices.find(p=>p.x===10&&p.z===10/64).y;
    assert.equal(ridge(),5);
    call('SetNeighbors',null,null,adj,null);
    at(adj,'SetNeighbors',tile,null,null,null);
    assert.equal(ridge(),0);
    assert.equal(data('GetHeight',64,1),5);
    assert.equal(g.$node.drawMesh.mesh.vertexCount,289);
    assert.equal(prepare().vertexCount,4225);
    at(adj,'set_heightmapMaximumLOD',0);
    assert.equal(ridge(),5);
    at(adj,'set_heightmapMaximumLOD',2);
    assert.equal(ridge(),0);
    call('SetNeighbors',null,null,null,null);
    assert.equal(ridge(),5);
});

test('Terrain can select detail for several views and ignore disabled, masked and off-frustum cameras',()=>{
    const {s,n,call,data,map}=patchTile();
    data('SetHeights',3,5,map(1,()=>1));
    const camera=(change={})=>({used:true,pose:{p:v(0,0,1)},image:{ortho:true,size:40},height:1000,mask:-1,...change});
    const prepare=(...images)=>{
        s.terrain.patches.prepare(null,images);
        return n.drawMesh.mesh.vertexCount;
    };
    const clip=s.cameras.geometry('CalculateFrustumPlanes',[{
        m00:.1,m01:0,m02:0,m03:-.5,
        m10:0,m11:.1,m12:0,m13:-1.6,
        m20:0,m21:0,m22:.1,m23:-.5,
        m30:0,m31:0,m32:0,m33:1
    }]);
    const away=camera({planes:clip});
    assert.equal(prepare(away),289);
    assert.equal(prepare(away,camera({used:false}),camera({mask:0}),camera({height:1})),289);
    assert.equal(prepare(away,camera()),1089);
    assert.equal(prepare(camera({image:{ortho:false,fov:1},pose:{p:v(0,0,-10000)}})),289);
    const size=v(1,2,1);
    call('set_patchBoundsMultiplier',size);
    size.y=1;
    assert.equal(call('get_patchBoundsMultiplier').y,2);
    assert.equal(prepare(away),1089);
    call('set_patchBoundsMultiplier',size);
    assert.equal(prepare(away),289);
    call('set_enableHeightmapLODFrustumCulling',false);
    assert.equal(prepare(away),1089);
});

function grassExperiment(){
    const f=patchTile(),{s,data}=f,mesh=s.meshes.create('Grass');
    const root=s.makeNode({name:'Prototype',kind:'MeshRenderer',filter:true,runtimeMesh:mesh,parts:[{color:[1,1,1,1]}],s:[3,2,4]});
    const p=s.call('DetailPrototype','.ctor',null,[]);
    Object.assign(p,{prototype:root.components.GameObject,renderMode:1,usePrototypeMesh:true,
        minWidth:1,maxWidth:1,minHeight:1,maxHeight:1});
    data('SetDetailResolution',16,8);
    data('SetDetailScatterMode',0);
    function geometry(verts){
        mesh.vertices=verts;mesh.vertexCount=verts.length;
        s.meshes.measure(mesh);s.meshes.dirty(mesh);
    }
    function compute(patch={}){
        Object.assign(p,patch);
        data('set_detailPrototypes',[p]);
        return data('ComputeDetailCoverage',0);
    }
    return {...f,mesh,root,p,geometry,compute};
}

test('Detail density follows the footprint around the mesh pivot, or local X bounds when instanced',()=>{
    const {mesh,data,root,geometry,compute}=grassExperiment();
    const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-6,`${a} vs ${b}`);
    geometry([v(-.5,-1,-.5),v(.5,0,-.5),v(.5,1,.5),v(-.5,0,.5)]);
    near(compute(),.707106769);
    near(compute({maxWidth:3}),.353553385);
    near(compute({maxHeight:3,density:2}),.707106769);
    near(compute({maxWidth:1,density:1,useInstancing:true}),1);
    geometry([v(4.5,0,-.5),v(5.5,0,-.5),v(5.5,8,.5)]);
    near(compute(),1);
    near(compute({useInstancing:false}),.09053575);
    geometry([v(1,0,0),v(0,0,1),v(0,1,0)]);
    near(compute(),.5);
    near(compute({useInstancing:true}),1);
    geometry([v(-1,0,-1.5),v(1,0,-1.5),v(1,1,1.5)]);
    data('RefreshPrototypes');
    near(data('ComputeDetailCoverage',0),.5);
    near(compute({useInstancing:false}),.2773501);
    data('SetDetailScatterMode',1);
    assert.equal(data('ComputeDetailCoverage',0),0);
    data('SetDetailScatterMode',0);
    near(data('ComputeDetailCoverage',0),.2773501);
    near(compute({prototype:null,usePrototypeMesh:false,prototypeTexture:{},renderMode:2}),1);
});

test('Static detail prefabs retain both footprint widths without holding editable mesh data',()=>{
    const {s,data}=patchTile();
    const root=s.makeNode({name:'Backdrop',kind:'MeshRenderer',filter:true,detailFootprint:[Math.sqrt(13),2],parts:[{color:[1,1,1,1]}]});
    const p=s.call('DetailPrototype','.ctor',null,[]);
    Object.assign(p,{prototype:root.components.GameObject,renderMode:1,usePrototypeMesh:true,
        minWidth:1,maxWidth:1,minHeight:1,maxHeight:1});
    data('SetDetailScatterMode',0);
    data('set_detailPrototypes',[p]);
    assert.ok(Math.abs(data('ComputeDetailCoverage',0)-.2773501)<1e-6);
    p.useInstancing=true;
    data('set_detailPrototypes',[p]);
    assert.equal(data('ComputeDetailCoverage',0),.5);
    assert.ok(!root.drawMesh?.mesh);
});
