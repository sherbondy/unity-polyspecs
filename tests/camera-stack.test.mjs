import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Record the camera/texture commands issued by the shipping display loop.
// This exercises allocation, reuse, clears and render ordering, not GPU pixels.
function attachSurfaces(){
    let serial=0;
    const objects=[];
    class Vector{constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}}
    class Layers{
        constructor(bits){this.bits=bits}
        union(b){return new Layers(this.bits|b.bits)}
        except(b){return new Layers(this.bits&~b.bits)}
    }
    class Mesh{
        appendVerticesInterleaved(){} appendIndices(){} updateMesh(){} eraseVertices(){}
        getMesh(){return this} getVerticesCount(){return 4}
    }
    const material={clone:()=>({mainPass:{}})},noop=()=>{};
    const api={
        vec2:Vector,vec3:Vector,vec4:Vector,MeshBuilder:Mesh,
        MeshTopology:{},MeshIndexType:{},Camera:{DeviceProperty:{},Type:{}},
        LayerSet:{makeUnique:()=>new Layers(1n<<BigInt(++serial))},BlendMode:{Disabled:'off',Normal:'alpha'},
        ClearColorOption:{CustomColor:'fill',None:'load'},RenderTargetProvider:{OutputResolution:{}},
        script:{flat:material,decal:material,filterPass:material},
        global:{scene:{createRenderTargetTexture:()=>({control:{},id:++serial})}}
    };
    function child(parent,name){
        const obj={name,enabled:true,createComponent(type){
            if(type==='Component.Camera')return obj.cam={colorRenderTargets:[{}],enabled:true};
            if(type==='Component.RenderMeshVisual')return obj.visual={setRenderOrder:noop};
            throw Error(type);
        },getTransform:()=>({setLocalPosition:noop,setLocalScale:noop,setLocalRotation:noop})};
        objects.push(obj);
        return obj;
    }
    const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/display.js','utf8');
    const display=runInNewContext(source+';polyDisplay',api)({},null,null,{renderOrder:100,renderLayer:new Layers(1n)},
        child,v=>v,q=>q,noop,noop,{});
    function update(state){
        display.update(state);
        const panel=objects.find(o=>o.name==='Game view').visual.mainMaterial.mainPass;
        const draws=objects.filter(o=>o.enabled&&o.cam?.enabled).sort((a,b)=>a.cam.renderOrder-b.cam.renderOrder);
        const rows=draws.map(({name,cam})=>{
            const material=objects.find(o=>o.enabled&&o.layer===cam.renderLayer&&o.visual)?.visual.mainMaterial;
            return {name,order:cam.renderOrder,read:material?.mainPass.baseTex?.id,write:cam.renderTarget.id,
                clear:cam.colorRenderTargets[0].clearColorOption,depth:cam.enableClearDepth};
        });
        return {rows,panel:panel.baseTex.id,blend:panel.blendMode,objects:objects.length};
    }
    update.assign=display.assign;
    update.backdrop=display.backdrop;update.opaque=display.opaque;
    update.cameras=()=>objects.filter(o=>o.name.startsWith('Camera ')&&o.cam?.enabled).map(o=>o.cam.renderLayer.bits);
    return update;
}

function screens(){
    const make=(id,clearFlags)=>({id,projection:{mask:1<<id,near:0.01,far:80,aspect:2,clearFlags,
        color:clearFlags===2,clear:[.1,.2,.3,0]}});
    const base=make(1,2),layer=make(2,3),top=make(3,4);
    const pass=n=>({n,info:n.projection}),view={...pass(base),base:true,layers:[pass(layer)]};
    const state={
        doc:{display:true,camera:1,aspect:2,kernelWidth:4,filterTint:true},map:{1:base},active:()=>true,
        features:{output:(n,info)=>({...info,...n.effect}),settings:()=>null},
        cameras:{screenViews:()=>[view],clipPlanes:()=>null,motion:()=>({p:{},q:{}}),
            output:()=>({aspect:2,x:.5,y:.5,u:1,t:1,sx:1,sy:1,ortho:true,size:1})}
    };
    return {base,layer,top,view,state,pass};
}
const kernel={taps:[[0,0,1]],step:1,alpha:[0,0]};
function contiguous({rows,panel}){
    let current;
    for(const [i,r] of rows.entries()){
        if(i)assert(r.order>rows[i-1].order);
        if(r.read){
            assert.equal(r.read,current,r.name+' consumes previous color');
            assert.notEqual(r.write,current,'no read/write alias');
        }else if(i){
            assert.equal(r.write,current,'load the shared attachment');
            assert.equal(r.clear,'load');
        }
        current=r.write;
    }
    assert.equal(current,panel);
}
test('pre-opaque filters read the base image before drawing a loaded overlay, then release their cameras',()=>{
    const draw=attachSurfaces(),{state,layer,view}=screens();
    layer.effect={priorKernels:Array(6).fill(kernel)};
    const frame=draw(state);
    contiguous(frame);
    assert.equal(frame.rows.length,8);
    assert.equal(frame.rows[0].name,'Camera 0');
    assert.equal(frame.rows[0].clear,'fill');
    assert.equal(frame.rows[7].name,'Camera 1');
    assert.equal(frame.rows[7].depth,true);
    assert.equal(frame.blend,'off');
    assert.deepEqual(draw(state),frame);
    const prior=view.layers.pop();
    let next=draw(state);
    contiguous(next);
    assert.equal(next.rows.length,1);
    view.layers.push(prior);
    state.doc.transparentScreen=true;
    next=draw(state);contiguous(next);
    assert.equal(next.blend,'alpha');
    assert.equal(next.objects,frame.objects);
});
test('stack color remains ordered through projection resolves, multiple overlays and early and late filters',()=>{
    const draw=attachSurfaces(),{base,layer,top,state,view,pass}=screens();
    view.layers.push(pass(top));
    const tone=[1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0];
    base.effect={grade:tone};
    layer.effect={priorKernels:[kernel],kernels:[kernel],grade:tone};
    top.effect={priorGrade:tone,kernels:[kernel]};
    const frame=draw(state);contiguous(frame);
    assert.deepEqual(frame.rows.map(r=>r.name),[
        'Camera 0','Projection resolve','Texture filter','Camera 1','Texture filter','Projection resolve',
        'Projection resolve','Camera 2','Texture filter']);
    assert.equal(frame.rows[7].depth,false);
    layer.effect=top.effect=base.effect=null;
    const next=draw(state);contiguous(next);
    assert.equal(next.rows.length,3);
});
test('light masks follow Game cameras, independent of the hidden light object and post-process layers',()=>{
    const draw=attachSurfaces(),{state,base,layer,view}=screens();
    layer.effect={priorKernels:[kernel,kernel]};
    draw(state);
    const n={light:{mask:2},layer:5},e={obj:{},visuals:[]};
    draw.assign(n,e);
    assert.equal(e.obj.layer.bits,0n);
    const primary=e.lightLayers;
    assert(primary.bits!==0n);
    n.light.mask=4;
    draw.assign(n,e);
    const menu=e.lightLayers;
    assert(menu.bits!==0n&&!(menu.bits&primary.bits));
    n.light.mask=-1;
    draw.assign(n,e);
    assert.equal(e.lightLayers.bits,primary.bits|menu.bits);
    view.layers.length=0;
    draw(state);
    draw.assign(n,e);
    assert.equal(e.lightLayers.bits,primary.bits);
    n.light.mask=-2147483648;
    draw.assign(n,e);
    assert.equal(e.lightLayers.bits,0n);
    base.projection.mask=-2147483648;
    draw(state);
    draw.assign(n,e);
    assert.equal(e.lightLayers.bits,primary.bits);
});

test('switching a shadow light to a spot restores its authored cone and origin and updates the draw layers',()=>{
    const src=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
    const sync=runInNewContext(src.slice(src.indexOf('function polySyncLight'),src.indexOf('function polyTouchRouter'))+';polySyncLight',{
        ShadowType:{ShadowMap:3,None:0},LightType:{Directional:1,Point:2,Spot:4}
    });
    const writes=[],light=new Proxy({},{set(t,k,v){t[k]=v;writes.push(k);return true}});
    const e={light,lightLayers:{bits:1}},l={type:'Directional',shadows:2,range:15,angle:36,inner:18,
        shadowNearPlane:.2,shadowStrength:.76};
    sync(e,l,true,100);
    assert.equal(light.autoLightSourcePosition,true);
    assert.equal(light.autoShadowFrustumSize,true);
    assert.equal(light.shadowFrustumNearClipPlane,20);
    assert.equal(light.renderLayer,e.lightLayers);
    assert(writes.indexOf('lightType')<writes.indexOf('shadowType'));
    writes.length=0;
    sync(e,l,true,100);
    assert.equal(writes.length,0);
    l.type='Spot';e.lightLayers={bits:4};
    sync(e,l,true,10);
    assert.equal(light.lightType,4);
    assert.equal(light.renderLayer.bits,4);
    assert.equal(light.autoLightSourcePosition,false);
    assert.equal(light.autoShadowFrustumSize,false);
    assert.equal(light.shadowFrustumNearClipPlane,2);
    assert.equal(light.falloffRange,150);
    assert.equal(light.outerConeAngleDegrees,18);
    assert.equal(light.innerConeAngleDegrees,9);
    assert.equal(light.shadowType,3);
    l.type='Point';
    sync(e,l,false,10);
    assert.equal(light.shadowType,0);
});

test('Scene Color renders only opaque game submeshes in a separate primary camera',()=>{
    const update=attachSurfaces(),{state,base,view}=screens();
    view.layers=[];base.components={Camera:{$enabled:true}};
    const surface={raw:{shader:'glass'},visible:true,layer:1};
    state.visible=[surface];state.doc.captureOpaque=true;
    state.doc.urp={supportsCameraOpaqueTexture:true};state.doc.panelShaders={glass:{opaque:true}};
    const a=update(state),opaque=update.opaque(surface);
    assert.equal(a.rows.length,2);
    assert.equal(a.rows[0].write,opaque.id);assert.equal(a.rows[1].write,a.panel);
    assert.notEqual(a.panel,opaque.id);assert(a.rows[0].order<a.rows[1].order);
    const layers=update.cameras(),[main,capture]=layers;
    const sub={},part0={material:{queue:2500}},part1={material:{queue:2501}};
    const n={visible:true,layer:1,raw:{},parts:[part0,part1]},e={obj:{},visuals:[]};
    e.visuals=[e.obj,sub].map(item=>({visual:{getSceneObject:()=>item}}));
    update.assign(n,e);
    assert.equal(e.obj.layer.bits,main|capture);
    assert.equal(sub.layer.bits,main);
    part0.material.queue=3000;part1.material.queue=2000;
    update.assign(n,e);
    assert.equal(e.obj.layer.bits,main);assert.equal(sub.layer.bits,main|capture);
    const reader={obj:{},visuals:[]};
    update.assign({...surface,parts:[{queue:2000}]},reader);
    assert.equal(reader.obj.layer.bits,main);
    update.assign({...n,ui:{},parts:[part1]},reader);
    assert.equal(reader.obj.layer.bits,main);
    state.doc.urp.supportsCameraOpaqueTexture=false;
    assert.equal(update(state).rows.length,1);assert.equal(update.opaque(surface),null);
    base.universal={};
    state.cameras.extension=(key,c)=>key==='get_requiresColorTexture'&&c===base;
    assert.equal(update(state).rows.length,2);
    assert.equal(update.opaque(surface),opaque);
    state.toolkit={views:{owner:n=>n===surface?{}:null}};
    assert.equal(update(state).rows.length,1);
    state.toolkit=null;surface.visible=false;
    assert.equal(update(state).rows.length,1);
});

test('Sorting layer and opaque scene captures remain separate even with eight active cameras',()=>{
    const update=attachSurfaces(),{state,base,view,layer,pass}=screens();
    view.layers=Array.from({length:7},()=>pass(layer));
    base.components={Camera:{$enabled:true}};
    state.visible=[{raw:{shader:'glass',readsBackdrop:true},visible:true,layer:1}];
    state.doc.captureOpaque=true;state.doc.captureLayer=3;
    state.doc.urp={supportsCameraOpaqueTexture:true};state.doc.panelShaders={glass:{opaque:true}};
    const a=update(state),bits=update.cameras();
    assert.equal(bits.length,10);
    const render=update.opaque(state.visible[0]),sort=update.backdrop();
    assert.equal(a.rows[0].write,render.id);assert.equal(a.rows[1].write,sort.id);
    assert.notEqual(render,sort);
    const n={raw:{},visible:true,layer:1,sortLayer:5,parts:[{queue:2000}]},e={obj:{},visuals:[]};
    update.assign(n,e);
    assert.equal(e.obj.layer.bits,bits[0]|bits[9]);
    n.parts[0].queue=3000;n.sortLayer=2;
    update.assign(n,e);
    assert.equal(e.obj.layer.bits,bits[0]|bits[8]);
    n.parts[0].queue=2000;
    update.assign(n,e);
    assert.equal(e.obj.layer.bits,bits[0]|bits[8]|bits[9]);
});
