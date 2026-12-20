import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath,play,decode} from '../tools/runtime.mjs';
const M=polyMath();
function fixture(){
    const projection={ortho:true,size:2,aspect:2,mask:1,near:.1,far:20};
    const sprites=[{name:'Square',mesh:'A',center:[0,0,0],size:[1,1,0]},
        {name:'Skewed',mesh:'B',center:[6,0,0],size:[1,1,0]}];
    const sprite=(id,p,opts={})=>({id,kind:'SpriteRenderer',sprite:0,p,parts:[{mesh:'A',color:[1,1,1,1]}],...opts});
    return polyScene({v:1,display:true,hasDisplay:true,aspect:2,camera:1,sprites,nodes:[
        {id:1,camera:true,projection,p:[0,0,-10]},
        sprite(2,[6,0,0],{shapes:[{size:[1,1,1]}]}),
        sprite(3,[-6,0,0],{parent:2}),
        sprite(4,[0,0,0],{layer:1}),
        sprite(5,[0,0,11]),
        sprite(6,[0,0,-11]),
        sprite(7,[6,0,0],{sprite:1}),
        sprite(8,[4.49,0,0]),
        sprite(9,[-20,2,0])
    ]},[]);
}
test('Offscreen parents, secondary cameras, mask changes and flipped bounds',()=>{
    const s=fixture(),c=s.visibility;
    c.prepare();
    assert.equal(c.required(s.map[2]),true);
    assert(s.map[2].culled);
    assert(s.active(s.map[2]));
    assert(!s.map[3].culled);assert(!s.map[8].culled);
    assert(s.map[4].culled&&s.map[5].culled&&s.map[6].culled&&s.map[7].culled);
    assert(!c.required(s.map[9]));
    assert.equal(s.physics.overlap(M.v(6),.1).length,1);
    s.map[7].flipX=true;
    s.map[1].projection.mask=3;c.prepare();
    assert(!s.map[4].culled&&!s.map[7].culled);
    const n=s.makeNode({camera:true,projection:{target:'rt',mask:1}});
    c.prepare();assert(!s.map[9].culled);
    s.enable(n,false);c.prepare();assert(s.map[9].culled);
    s.map[1].p.x=-20;c.prepare();assert(!s.map[9].culled);
    s.doc.display=false;c.prepare();
    assert(s.nodes.every(n=>!n.culled));
});
test('Rotated camera, reparented bones and non-uniform ancestors remain conservative',()=>{
    const s=fixture(),c=s.visibility;
    s.map[1].q=M.axisAngle(90,M.v(0,0,1));
    s.map[8].p=M.v(0,4.1,0);
    s.map[7].skin={bones:[9],root:9};
    c.prepare();assert(c.required(s.map[9]));assert(!s.map[8].culled);
    s.map[2].s=M.v(-4,.5,1);s.map[3].p=M.v(1.5,0,0);
    c.prepare();assert(!s.map[3].culled);
    delete s.map[7].skin;c.prepare();assert(!c.required(s.map[9]));
});
test('Tile batches retain Unity-space bounds across an offscreen edit',()=>{
    const {state:s,tick,script}=play('../Validation/Fixtures/tiles');
    tick();const probe=script('TileProbe'),m=probe.map;
    const draw=()=>s.tiles.geometry(m,k=>decode(s.doc.meshes[k]));
    const count=draw().size;
    s.call(m.$type,'SetTile',m,[M.v(1024,1024),probe.alternate]);
    const parts=[...draw().values()];
    assert(parts.length>count);
    s.visibility.prepare();
    for(const p of parts)assert(p.bounds&&p.bounds.size.every(v=>v>=0));
    assert(parts.some(p=>!s.visibility.inside(m.$node,p.bounds)));
});
test('Physics cache observes dimension, pose and hierarchy edits in the same frame',()=>{
    const s=fixture(),a=s.map[2],raw=a.shapes[0],get=()=>s.physics.shape(a,raw);
    const b=get();assert.equal(b,get());
    raw.size.x=2;assert.equal(get().half.x,1);
    raw.center.y=2;assert.equal(get().center.y,2);
    a.p.x=0;assert.equal(get().center.x,0);
    assert.equal(s.physics.all(true).length,0);
    assert.equal(s.physics.all(false,2).length,0);
    const body=s.makeNode({body:{mass:1,kinematic:true}});
    s.detach(a,body,false);assert.equal(get().owner,body);
});

function frustum(){
    const projection={ortho:false,fov:90,aspect:1,mask:1,near:.25,far:40};
    const mesh=(id,p,opts={})=>({id,p,kind:'MeshRenderer',bounds:{center:[0,0,0],size:[1,1,1]},
        parts:[{mesh:'A',color:[1,1,1,1]}],renderFlags:[1,true,true,1,1],...opts});
    return polyScene({v:1,display:true,hasDisplay:true,aspect:1,camera:1,nodes:[
        {id:1,camera:true,projection},
        mesh(2,[14,0,10]),mesh(3,[-12,0,0],{parent:2}),
        mesh(4,[10.99,0,10]),mesh(5,[0,30,10]),mesh(6,[0,0,-3]),
        mesh(7,[0,0,41]),mesh(8,[0,0,10],{layer:1}),
        {id:9},mesh(10,[21,0,10],{shapes:[{size:[1,1,1]}]})
    ]},[]);
}
test('Perspective rendering skips distant meshes while preserving transforms and physics',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    c.prepare();
    assert(n[2].culled&&c.required(n[2])&&c.required(n[3])&&!n[3].culled);
    assert(!n[4].culled); // nearest side of the box intersects the sloping plane
    for(const i of [5,6,7,8,10])assert(n[i].culled&&!c.required(n[i]));
    assert.equal(s.physics.overlap(M.v(21,0,10),.1).length,1);
    n[2].p.x=0;n[1].projection.mask=3;c.prepare();
    assert(!n[2].culled&&n[3].culled&&!n[8].culled);
    s.secondaryMask=1;c.prepare();assert(!n[7].culled);
    s.secondaryMask=0;c.prepare();assert(n[7].culled);
    n[7].bounds.size[2]=4;c.prepare();assert(!n[7].culled);
    n[5].pinned=true;c.prepare();assert(c.required(n[5]));
    s.doc.display=false;c.prepare();assert(s.nodes.every(n=>!n.culled&&c.required(n)));
});
test('Shadow reach, layer masks and renderer overrides are conservative',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    n[9].light={type:'Directional'};
    s.shadowSource=n[9];
    n[9].q=M.axisAngle(90,M.v(0,1,0));c.prepare();
    assert(!n[10].culled&&n[5].culled&&n[8].culled);
    n[9].q=M.axisAngle(90,M.v(1,0,0));c.prepare();
    assert(n[10].culled&&!n[5].culled);
    n[5].renderFlags=[0];c.prepare();assert(n[5].culled);
    n[9].light.type='Spot';c.prepare();assert(!n[10].culled&&n[5].culled);
    s.shadowSource=null;
    n[10].fixedBox={center:M.v(0,0,10),extents:M.v(1,1,1)};
    c.prepare();assert(!n[10].culled);
    n[10].fixedBox=null;n[10].skin={bones:[5],root:5};
    c.prepare();assert(!n[10].culled&&c.required(n[5]));
});
test('Camera shifts, motion and rotated nonuniform negative scales retain intersecting geometry',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    n[1].projection.customProjection={m00:1,m11:1,m02:.6,m12:0,m33:0};
    c.prepare();assert(!n[2].culled);
    delete n[1].projection.customProjection;
    n[2].s=M.v(-4,.3,2);n[2].q=M.axisAngle(29,M.v(0,0,1));
    n[3].p=M.v(-.25,0,0);n[3].q=M.axisAngle(54,M.v(0,1,0));
    let hits=0,misses=0;
    for(let angle=-180;angle<180;angle+=2){
        const q=n[1].q=M.axisAngle(angle,M.v(0,1,0));
        c.prepare();
        for(const dx of [-.5,.5])for(const dy of [-.5,.5])for(const dz of [-.5,.5]){
            const p=M.rotate(M.inv(q),s.project(n[3],M.v(dx,dy,dz)));
            if(p.z>.25&&p.z<40&&Math.max(Math.abs(p.x),Math.abs(p.y))<p.z){
                ++hits;
                assert(!n[3].culled&&c.required(n[2]),'angle '+angle);
            }
        }
        if(n[3].culled)++misses;
    }
    assert(hits>100&&misses>60);
});

function viewport(s,info,x=0,y=0,z=0,turn=0){
    const pose={p:M.v(x,y,z),q:M.axisAngle(turn,M.v(0,1,0))};
    return {info,pose,image:s.cameras.output(info,pose)};
}
test('Supplemental cameras keep a union of frustums, including masked layers and attached transforms',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    const a=viewport(s,n[1].projection);
    const b=viewport(s,{ortho:true,size:1,aspect:1,mask:1,near:.1,far:11},14);
    const d=viewport(s,{...a.info,mask:2,far:20},0,0,20,180);
    const views=[a,b,d];
    s.secondaryMask=3;c.prepare(a,views,3);
    assert(!n[2].culled&&!n[3].culled&&!n[8].culled);
    for(const i of [5,6,7,10])assert(n[i].culled&&!c.required(n[i]));
    const rev=c.revision;
    c.prepare(a,views,3);assert.equal(c.revision,rev);
    b.pose.p.x=21;
    c.prepare(a,views,3);
    assert(c.revision!==rev&&n[2].culled&&c.required(n[2])&&!n[3].culled&&!n[10].culled);
    s.secondaryMask=1;c.prepare(a,views,2);
    assert(n[8].culled&&!n[10].culled);
    // The host may have no pose available for an additional layer.
    s.secondaryMask=3;c.prepare(a,views,2);
    assert(!n[8].culled&&n[7].culled);
    s.secondaryMask=0;c.prepare(a,views,1);assert(n[8].culled&&n[10].culled);
});
test('A camera used for a reflection keeps its shadow casters outside the primary camera',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    const a=viewport(s,n[1].projection),b=viewport(s,{ortho:true,size:1,aspect:1,mask:1,near:.1,far:13},21,25);
    s.secondaryMask=1;s.shadowSource=n[9];n[9].light={type:'Directional'};
    n[9].q=M.axisAngle(90,M.v(1,0,0));c.prepare(a,[a,b],2);
    assert(!n[10].culled);
    n[9].q=M.axisAngle(90,M.v(0,1,0));a.info={...a.info,mask:2};
    c.prepare(a,[a,b],2);
    assert(n[10].culled);
    n[9].q=M.axisAngle(90,M.v(1,0,0));c.prepare(a,[a,b],2);
    assert(!n[10].culled);
    n[10].renderFlags=[0];c.prepare(a,[a,b],2);
    assert(n[10].culled);
});
test('Sprite and tile bounds keep the views of each actual camera without leaking into unrelated layers',()=>{
    const s=fixture(),c=s.visibility,n=s.map;
    const a=viewport(s,n[1].projection,0,0,-10);
    const b=viewport(s,n[1].projection,6,0,-10);
    s.secondaryMask=1;c.prepare(a,[a,b],2);
    assert(!n[2].culled&&n[4].culled&&n[9].culled);
    assert(c.sphere(M.v(6,0,0),.25,0)&&!c.sphere(M.v(-20,2,0),.25,0));
    const seen=c.revision;
    b.pose.p.x=-20;b.pose.p.y=2;
    c.prepare(a,[a,b],2);
    assert(c.revision!==seen&&n[2].culled&&!n[9].culled&&!n[3].culled&&c.required(n[2]));
});
test('Combined secondary, shifted and rotating views retain every renderer each view can see alone',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    const views=[viewport(s,n[1].projection),
        viewport(s,{...n[1].projection,mask:3,customProjection:{m00:2,m11:1,m02:.8,m12:0,m33:0}},-3),
        viewport(s,{ortho:true,size:11,aspect:1.5,mask:1,near:.1,far:300},8,20,-7)];
    const ids=[2,3,4,5,6,7,8,10];
    for(let k=0;k<360;k+=5){
        views[1].pose.q=M.axisAngle(k,M.v(0,1,0));views[2].pose.q=M.axisAngle(-k,M.v(1,0,0));
        const each=new Set();
        s.secondaryMask=0;
        for(const v of views){
            c.prepare(v);
            for(const id of ids)if(!n[id].culled)each.add(id);
        }
        s.secondaryMask=3;c.prepare(views[0],views,views.length);
        for(const id of ids)assert.equal(!n[id].culled,each.has(id),'object '+id+' at angle '+k);
    }
});

test('The receiver range limits directional sweeps without clipping distant visible meshes or their parents',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    n[9].light={type:'Directional'};s.shadowSource=n[9];
    n[9].q=M.axisAngle(90,M.v(0,1,0));
    s.doc.shadowRange=15;c.prepare();
    assert(c.required(n[10])); // casts across x to a receiver ten units deep
    s.doc.shadowRange=5;c.prepare();
    assert(n[10].culled&&!c.required(n[10]));
    assert(!n[4].culled&&!n[3].culled&&c.required(n[2])); // visible beyond shadow range
    n[10].p.z=4;c.prepare();
    assert(c.required(n[10]));
    s.doc.shadowRange=0;c.prepare();
    assert(n[10].culled);
    s.doc.shadowRange=400;c.prepare();
    assert(c.required(n[10]));
    n[10].p.z=42;c.prepare();
    assert(n[10].culled);
    n[9].q=M.axisAngle(0,M.v(0,1,0));s.doc.shadowRange=25;c.prepare();
    assert(c.required(n[10])); // far caster reaching across the shadow distance
});

test('The active URP asset, quality level and shadow options drive the next visibility pass',()=>{
    const original=frustum().doc;
    const pipeline='Rendering.Universal.UniversalRenderPipelineAsset';
    const q={names:['Low','High'],index:0,defaultPipeline:-1,
        levels:[{pipeline:0,shadows:0,shadowDistance:1},{pipeline:-1,shadows:1,shadowDistance:20}],
        pipelines:[{name:'Effects',type:pipeline,shadowDistance:4,supportsAdditionalLightShadows:false}]};
    const s=polyScene({...original,host:{quality:q}},[]);
    const c=s.visibility,n=s.map;
    n[9].light={type:'Directional'};s.shadowSource=n[9];
    n[9].q=M.axisAngle(90,M.v(0,1,0));c.prepare();
    assert.equal(s.shadowRange(true),4);assert.equal(s.shadowRange(false),0);
    assert(n[10].culled);
    const asset=s.call('Rendering.GraphicsSettings','get_currentRenderPipeline',null,[]);
    s.call(pipeline,'set_shadowDistance',asset,[13]);c.prepare();
    assert(!n[10].culled);
    s.call(pipeline,'set_shadowDistance',asset,[-1]);c.prepare();
    assert(n[10].culled);
    s.call('QualitySettings','SetQualityLevel',null,[1]);c.prepare();
    assert.equal(s.shadowRange(true),20);
    assert(!n[10].culled);
    s.call('QualitySettings','set_shadows',null,[0]);c.prepare();
    assert(n[10].culled);
});

test('clustered culling preserves per-camera level selection, reflected shadows and same-frame bounds edits',()=>{
    let seed=426;
    function rand(){seed=1664525*seed+1013904223>>>0;return seed/4294967296}
    const s=frustum(),c=s.visibility,n=s.map,draws=[];
    const info=n[1].projection;
    const a=viewport(s,info),b=viewport(s,{...info,mask:3,far:500},4,22,-7,25);
    const d=viewport(s,{ortho:true,size:13,aspect:1.4,mask:2,near:.1,far:130},6,0,4);
    for(let i=0;i<744;i++){
        const x=rand()*150-75,y=rand()*150-75,z=rand()*200-60,scale=2**(i%11-6);
        const item=s.makeNode({kind:'MeshRenderer',p:[x,y,z],layer:i%2,
            bounds:{center:[.3,-.2,.1],size:[scale,scale*.2,scale*3]},
            parts:[{mesh:'A',color:[1,1,1,1]}],renderFlags:[i%4]});
        item.levelMask=i%8;draws.push(item);
    }
    const probe=draws[0];probe.fixedBox={center:M.v(1),extents:M.v(2)};
    n[9].light={type:'Directional'};s.shadowSource=n[9];
    const all=Array.from(s.visible),views=[a,b,d];
    let kept=0,dropped=0;
    for(let i=0;i<28;i++){
        n[9].q=M.axisAngle(i*13,M.v(1,0,0));
        s.doc.shadowRange=[0,5,70,1000][i%4];
        n[9].light.type=i%7?'Directional':'Spot';
        b.pose.q=M.axisAngle(i*27,M.v(0,1,0));
        a.pose.p.z=rand()*25;
        d.pose.p.x=rand()*50;
        probe.fixedBox.center.z=i%2?28:-19;
        probe.fixedBox.extents.x=i%5;
        probe.levelMask=i%8;
        draws[12+i].bounds.size[0]=rand()*280;
        draws[19+i].p.z=rand()*75;
        draws[31+i].p.x*=.4;
        s.secondaryMask=3;
        c.prepare(a,views,3,true);
        const grouped=draws.map(m=>m.culled);
        // Repeat in small, independent batches. Each renderer still sees
        // the same three camera poses and the same directional light.
        for(let start=0;start<draws.length;start+=124){
            s.visible.clear();
            for(let j=start;j<start+124;j++)s.visible.add(draws[j]);
            c.prepare(a,views,3,true);
            for(let j=start;j<start+124;j++){
                const m=draws[j];
                assert.equal(grouped[j],m.culled,'renderer '+j+' in frame '+i);
                if(m.levelMask===7)assert(m.culled);
                if(m.culled)dropped++;else kept++;
            }
        }
        s.visible.clear();for(const item of all)s.visible.add(item);
    }
    assert(kept>500&&dropped>500);
});

test('a renderer selected in just one view is culled only when that view misses',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    const a=viewport(s,n[1].projection),b=viewport(s,n[1].projection,21);
    n[10].levelMask=1;
    c.prepare(a,[a,b],2,true);
    assert(!n[10].culled);
    n[10].levelMask=2;
    c.prepare(a,[a,b],2,true);
    assert(n[10].culled);
    c.prepare(a,[a,b],2);
    assert(!n[10].culled);
    s.secondaryMask=2;n[8].levelMask=3;
    c.prepare(a,[a,b],2,true);
    assert(!n[8].culled);
});

test('Panel distance, renderer lists and command-only views exclude only fully hidden meshes',()=>{
    const s=frustum(),c=s.visibility,n=s.map;
    const primary={...n[1].projection,layerCullDistances:[9.5]};
    const a=viewport(s,primary),b=viewport(s,{...n[1].projection,onlyDraws:true});
    const prepare=()=>c.prepare(a,[a,b],2,true);
    prepare();
    // A depth cutoff includes a box's radius. A spherical cutoff also
    // accounts for X and Y. Editing the existing camera must take effect.
    assert(!n[3].culled&&!n[4].culled);
    primary.layerCullSpherical=true;prepare();
    assert(!n[3].culled&&n[4].culled);
    primary.layerCullDistances[0]=8;
    prepare();assert(n[3].culled);
    b.info.onlyDraws=false;b.info.featureList=new Set([n[4]]);
    prepare();assert(n[3].culled&&!n[4].culled);
    b.info.featureList.add(n[3]);prepare();assert(!n[3].culled);
    b.info.graphSubview=true;prepare();assert(n[3].culled&&n[4].culled);
    primary.layerCullDistances[0]=0;prepare();assert(!n[3].culled&&!n[4].culled);
    // Backdrop and unenumerated cameras can see geometry omitted by the panel.
    primary.featureList=new Set();
    s.doc.captureLayer=0;prepare();
    assert(!n[3].culled&&!n[4].culled);
});

test('URP batching follows the configured level before rendering and after an asset change',()=>{
    const pipeline='Rendering.Universal.UniversalRenderPipelineAsset';
    const quality={names:['Portable','Main'],index:1,defaultPipeline:1,batch:false,
        levels:[{pipeline:0},{pipeline:-1}],pipelines:[
            {name:'Portable',type:pipeline,useSRPBatcher:false},
            {name:'Standard',type:pipeline,useSRPBatcher:true}]};
    const s=polyScene({v:1,origin:[0,0,0],rotation:[0,0,0,1],scale:100,nodes:[],host:{quality}},[]);
    const graphics=(key,...args)=>s.call('Rendering.GraphicsSettings',key,null,args);
    const current=()=>graphics('get_useScriptableRenderPipelineBatching');
    const level=i=>s.call('QualitySettings','SetQualityLevel',null,[i]);
    const standard=graphics('get_currentRenderPipeline');
    assert.equal(current(),1);
    level(0);assert.equal(current(),0);
    s.call(pipeline,'set_useSRPBatcher',standard,[0]);
    level(1);assert.equal(current(),0);
    s.call(pipeline,'set_useSRPBatcher',standard,[1]);
    assert.equal(current(),1);
    graphics('set_useScriptableRenderPipelineBatching',0);
    assert.equal(current(),0);
    level(0);level(1);assert.equal(current(),1);
});
