import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {polyScene,polyDecode,polyMath,polyForward,pkg} from '../tools/runtime.mjs';

const M=polyMath();
function scene(){
    const material={materialId:7,shader:'Coating',meshShader:'sg3',lit:true,uv:[2,3,.2,.3],
        cull:0,zwrite:1,ztest:4,color:[.1,.3,.8,1],metallic:.7,roughness:.35,
        values:{'@_Layer':'detail','@_Layer_ST':[4,2,.1,.6],'@_Wet':0,'@_Falloff':.25},vectors:['@_Layer_ST']};
    const parameters=[['ps0','_BaseColor','color',4],['ps1','_Wet','keyword',1,1],['ps2','_Layer','texture',0,0,1,2],
        ['ps3','_Layer_ST','tiling',4],['ps4','_MainTex_ST','tiling',4],['ps5','_Falloff','value',1],
        ['ps6','_Bump','normal',0,3],['ps7','_EmissionTex','texture',0,1],['ps8','_Smoothness','value',1],
        ['ps9','position','position',3],['ps10','smooth','smooth',1]];
    return polyScene({v:1,materialOps:true,paints:{7:material},spatialShaders:{Coating:'sg3'},panelShaders:{sg3:{parameters,mesh:true,forward:true,tangent:true}},
        nodes:[1,2].map(id=>({id,kind:'MeshRenderer',p:[id,0,0],parts:[{materialId:7,color:[1,1,1,1],mesh:'m'}]}))},[]);
}
const renderer=(s,n,method,...args)=>s.call('Renderer',method,s.component(n,'Renderer'),args);
function host(){
    const binding={
        vec4:class {constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}},
        TextureFormat:{RGBA8Unorm:0},FilteringMode:{Bilinear:1,Nearest:2},WrapMode:{Repeat:0,MirroredRepeat:2,ClampToEdge:1},
        ProceduralTextureProvider:{createWithFormat:()=>({control:{setPixels(x,y,w,h,values){this.bytes=Array.from(values)}}})}
    };
    const fn=vm.runInNewContext(readFileSync(resolve(pkg,'Runtime~/panelPass.js'),'utf8')+';polyPanelPass',binding);
    return fn(M,'white',(_doc,id,item,slot)=>{item.pass[slot]=id});
}

test('A 3D graph follows shared materials, renderer copies and property blocks without remapping geometry UVs',()=>{
    const s=scene(),a=s.map[1],b=s.map[2],p=a.parts[0],q=b.parts[0];
    assert.equal(p.meshShader,'sg3');assert.equal(p.material,q.material);assert.equal(p.uv,null);
    assert.equal(p.material.cull,0);assert.equal(p.material.zwrite,1);
    const copy=renderer(s,a,'get_material');
    assert.notEqual(copy,q.material);
    const set=(method,...args)=>s.call('Material',method,copy,args);
    set('SetFloat','_Falloff',.9);set('SetFloat','_Smoothness',.75);
    set('SetTextureScale','_Layer',M.v2(6,7));
    set('SetTextureOffset','_Layer',M.v2(.25,.5));
    set('SetTextureOffset','_MainTex',M.v2(.1,.8));
    assert.equal(set('GetTextureScale','_Layer').x,6);
    assert.equal(set('GetTextureScale','_MainTex').x,2);
    assert.equal(s.visual.property(q,'_Falloff'),.25);
    assert.equal(p.uv,null);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    s.call('MaterialPropertyBlock','SetColor',block,['_BaseColor',M.color(.9,.2,.1,1)]);
    renderer(s,a,'SetPropertyBlock',block);
    const apply=host(),item={pass:{samplers:{ps2:{}}}};
    apply(s,item,a,null,null,null,true,p);
    const pass=item.pass;
    assert.equal(pass.ps0.x,.9);assert.equal(pass.ps3.y,7);assert.equal(pass.ps3.w,.5);
    assert.equal(pass.ps4.x,2);assert.equal(pass.ps4.w,.8);assert.equal(pass.ps5.x,.9);
    assert.equal(pass.ps8.x,.75);assert.equal(pass.ps9.x,1);
    renderer(s,a,'SetPropertyBlock',null);
    apply(s,item,a,null,null,null,false,p);
    assert.equal(pass.ps0.x,.1);
    s.dispose(a);assert.equal(copy.users.size,0);
});
test('Graph keywords, sampler states and missing texture defaults remain independent per renderer',()=>{
    const s=scene(),a=s.map[1],b=s.map[2],p=a.parts[0];
    const copy=renderer(s,a,'get_material');
    const apply=host(),item={pass:{samplers:{ps2:{}}}},pass=item.pass;
    const bind=(node,swap=false)=>apply(s,item,node,null,null,null,swap,node.parts[0]);
    bind(a,true);
    assert.equal(pass.ps1.x,0);
    assert.equal(pass.ps2,'detail');
    assert.deepEqual(pass.samplers.ps2,{filtering:2,wrap:2});
    assert.deepEqual(pass.ps6.control.bytes,[128,128,255,255]);
    assert.deepEqual(pass.ps7.control.bytes,[0,0,0,255]);
    s.call('Material','EnableKeyword',copy,['_Wet']);bind(a);
    assert.equal(pass.ps1.x,1);
    bind(b);assert.equal(pass.ps1.x,0);assert.equal(pass.ps9.x,2);
    s.call('Shader','EnableKeyword',null,['_Wet']);bind(b);
    assert.equal(pass.ps1.x,1);
    s.call('Shader','DisableKeyword',null,['_Wet']);bind(b);
    assert.equal(pass.ps1.x,0);
    s.time.smoothDeltaTime=.08;bind(a);
    assert.equal(pass.ps10.x,.08);assert.equal(p.meshShader,'sg3');
});
test('The graph color stream coexists with reflected tangents and skinned positions',()=>{
    const bytes=new Uint8Array(40+14*3);
    const colors=Uint8Array.of(255,0,16,255,0,200,0,15,0,0,255,128);
    const mesh={v:bytes,i:new Uint8Array([0,0,1,0,2,0]),color32:colors,tangent:Uint8Array.from([127,0,0,127,127,0,0,127,127,0,0,127])};
    assert.throws(()=>polyDecode({...mesh,color32:colors.subarray(1)},x=>x),/color stream/);
    const data=polyDecode(mesh,x=>x);
    data.skin={bones:new Uint8Array(12),weights:new Float32Array(12)};
    data.skin.bones[4]=12;data.skin.weights[4]=.5;
    const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
    const code=source.slice(source.indexOf('function skinVertices('),source.indexOf('function sameUV('));
    const pack=vm.runInNewContext(code+';skinVertices');
    const result=pack(data);
    assert.equal(result.length,60);
    assert.equal(result[8],1);assert.equal(result[11],-1);
    assert.equal(result[14],16/255);assert.equal(result[33],200/255);
    assert.equal(result[36],12.5);assert.equal(result[55],128/255);
});

test('Unlit graphs see the rotating main light and stage axes without receiving lit uniforms',()=>{
    const {q,v}=M;
    const frame=polyForward(M,{limit:4,sky:[]},q);
    const lamp=(intensity,type='Directional',rotation=q(0,0,0,1))=>({
        light:{enabled:true,type,color:{r:1,g:.25,b:.1},intensity},pose:{q:rotation,p:v()}
    });
    const dim=lamp(.15),bright=lamp(.85,'Directional',q(0,1,0,0)),point=lamp(90,'Point');
    const state={lamps:new Set([dim,bright,point]),active:()=>true,world:n=>n.pose,harmonics:{}};
    const pass={},item={},program={axes:true,mainLight:true};
    const inverse={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};
    function tick(swap=false){frame.begin(state,inverse);frame.spatial(item,pass,swap,program)}
    tick(true);
    assert.equal(pass.sunDirection.z,-1);
    assert.deepEqual(Object.keys(pass),['axisX','axisY','axisZ','sunDirection']);
    assert.equal(pass.axisZ.z,-1);
    state.harmonics.explicitSun={$node:dim};tick();
    assert.equal(pass.sunDirection.z,1);
    const sun=pass.sunDirection;
    inverse.column3=q(21,54,106,1);tick();
    assert.equal(sun,pass.sunDirection);
    assert.equal(pass.axisZ.w,-106);
    dim.pose={...dim.pose,q:q(.5,.5,.5,.5)};tick();
    assert.equal(pass.sunDirection.x,1);
    dim.light.enabled=false;tick();
    assert.equal(pass.sunDirection.z,-1);
    bright.light.enabled=false;tick();
    assert.equal(pass.sunDirection.z,-1);
    assert.equal(pass.sunDirection.x,0);
});

test('A graph preserves overlapping Unity property names, including primary texture transforms and block overrides',()=>{
    const values={'@_Color':[.2,.2,0,1],'@_BaseColor':[.6,.6,.1,1],'@_MainTex':'guide','@_BaseMap':'leaf',
        '@_MainTex_ST':[1,.4,.2,.3],'@_BaseMap_ST':[4,2,3,0],'@_Glossiness':.14,'@_Smoothness':.41};
    const parameters=[['_A','_MainTex','texture',0],['_B','_BaseMap','texture',0],
        ['_C','_Color','color',4],['_BC','_BaseColor','color',4],['_U','_MainTex_ST','tiling',4],['_V','_BaseMap_ST','tiling',4],
        ['_S','_Smoothness','value',1],['_G','_Glossiness','value',1]];
    const material={materialId:20,shader:'Leaves',meshShader:'sg3',color:[1,1,1,1],lit:true,
        values,vectors:['@_MainTex_ST','@_BaseMap_ST']};
    const defaults={values:{...values,'@_Smoothness':.93},vectors:material.vectors,transparent:true,cull:2,zwrite:2,blend:1};
    const s=polyScene({v:1,materialOps:true,paints:{20:material},spatialShaders:{Leaves:'sg3'},
        panelShaders:{sg3:{parameters,mainColor:'_BaseColor',mainTexture:'_BaseMap',defaults,mesh:true,forward:true}},
        nodes:[{id:1,kind:'MeshRenderer',parts:[{materialId:20,color:[1,1,1,1],mesh:'m'}]}]},[]);
    const node=s.map[1],part=node.parts[0],copy=renderer(s,node,'get_material');
    const set=(method,...args)=>s.call('Material',method,copy,args);
    const apply=host(),item={pass:{}},pass=item.pass;
    const draw=(swap=false)=>apply(s,item,node,null,null,null,swap,part);
    draw(true);
    assert.equal(pass._A,'guide');assert.equal(pass._B,'leaf');
    assert.equal(pass._C.x,.2);assert.equal(pass._BC.x,.6);
    assert.equal(pass._U.x,1);assert.equal(pass._V.x,4);
    assert.equal(pass._S.x,.41);assert.equal(pass._G.x,.14);
    set('set_color',M.color(.9,.4,.1,1));
    set('set_mainTextureScale',M.v2(8,9));
    set('SetTextureOffset','_MainTex',M.v2(.88,.9));
    assert.equal(set('GetColor','_BaseColor').r,.9);
    assert.equal(set('get_mainTextureOffset').x,3);
    draw();
    assert.equal(pass._C.x,.2);assert.equal(pass._BC.x,.9);
    assert.equal(pass._V.x,8);assert.equal(pass._U.z,.88);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    const call=(method,...args)=>s.call('MaterialPropertyBlock',method,block,args);
    for(const [key,value] of [['_Smoothness',.82],['_Glossiness',.1]])call('SetFloat',key,value);
    call('SetColor','_BaseColor',M.color(.43,0,1,1));
    call('SetColor','_Color',M.color(.76,0,1,1));
    assert.equal(call('GetFloat','_Smoothness'),.82);
    assert.equal(call('GetColor','_BaseColor').r,.43);
    renderer(s,node,'SetPropertyBlock',block);draw();
    assert.equal(pass._C.x,.76);assert.equal(pass._BC.x,.43);
    assert.equal(pass._S.x,.82);assert.ok(Math.abs(pass._G.x-.1)<1e-9);
    renderer(s,node,'SetPropertyBlock',null);
    const shader=s.call('Shader','Find',null,['Leaves']);
    const fresh=s.call('Material','.ctor',null,[shader]);
    assert.equal(fresh.meshShader,'sg3');assert.equal(fresh.zwrite,2);
    renderer(s,node,'set_sharedMaterial',fresh);draw(true);
    assert.equal(pass._S.x,.93);assert.equal(pass._BC.x,.6);
    assert.equal(pass._U.z,.2);
    assert.equal(pass._V.x,4);
});

test('Orthographic views use one world direction across the mesh and respond to camera changes',()=>{
    const {q,v}=M;
    const frame=polyForward(M,{limit:0,sky:[]},q);
    const a={projection:{ortho:true},pose:{q:q(0,0,0,1)}},b={projection:{ortho:false}};
    let main=a;
    const state={cameras:{main:()=>({$node:main}),motion:n=>n.pose},world:()=>assert.fail('custom camera matrix ignored')};
    const inv={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};
    const pass={},item={},lit={},surface={};
    function tick(swap=false){
        frame.begin(state,inv);
        frame.spatial(item,pass,swap,{axes:true,viewDirection:true});
        frame.apply(state,surface,lit,{},swap);
        assert.equal(pass.viewAxis,lit.viewAxis);
        return pass.viewAxis;
    }
    const first=tick(true);
    assert.deepEqual(first,q(0,0,-1,1));
    a.pose.p=v(15,20,40);
    assert.equal(tick(),first);
    a.pose.q=q(0,1,0,0);
    assert.deepEqual(tick(),q(0,0,1,1));
    main=b;
    assert.deepEqual(tick(),q(0,0,0,0));
    main=a;
    assert.deepEqual(tick(),q(0,0,1,1));
});

const lens=readFileSync(resolve(pkg,'Runtime~/lens.js'),'utf8');
function runtimeSlice(start,end,globals){
    const a=lens.indexOf(start),b=lens.indexOf(end,a);
    assert(a>0&&b>a);
    return vm.runInNewContext(lens.slice(a,b)+'\n'+globals.result,globals);
}
test('The scene environment uploads once, fills remaining reflection weight and follows intensity',()=>{
    const atlas={edge:4,mips:3,pixels:Buffer.alloc(512,145).toString('base64')};
    const uploads=[],vec4=class {constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}};
    const bind=runtimeSlice('function sceneReflection(','function releaseTarget(',{
        reflectionImages:new WeakMap(),white:'white',vec4,TextureFormat:{RGBA8Unorm:3},
        decodeBytes:s=>Buffer.from(s,'base64'),
        ProceduralTextureProvider:{createWithFormat:(width,height,format)=>({
            width,height,format,control:{setPixels:(...args)=>uploads.push(args)}})},
        reflectionImage:(s,t)=>t, result:'bindReflections'
    });
    const state={doc:{forward:{reflectionAtlas:atlas,sky:Array(7).fill([0,0,0,.6])}}};
    const item={},pass={},node={};
    bind(state,item,pass,node,true);
    assert.equal(uploads.length,1);
    assert.deepEqual(uploads[0].slice(0,4),[0,0,16,8]);
    assert.deepEqual(uploads[0][4],Buffer.alloc(512,145));
    assert.equal(pass.probeMap0.format,3);
    assert.equal(pass.probeMap1,'white');
    assert.deepEqual(pass.probeData0,new vec4(1,.6,.125,2));
    const image=pass.probeMap0,prior=pass.probeData0;
    bind(state,item,pass,node,false);
    assert.equal(pass.probeData0,prior);
    state.harmonics={setting:name=>name==='get_reflectionIntensity'?1.25:0};
    bind(state,item,pass,node,false);
    assert.equal(pass.probeData0.y,1.25);
    state.probes={binding:(_,i)=>i?null:{weight:.75,subject:{reflection:{intensity:2}}},
        current:()=>({asset:'local',edge:32,mips:5}),sky:()=>null};
    bind(state,item,pass,node,false);
    assert.equal(pass.probeMap0,'local');
    assert.deepEqual(pass.probeData0,new vec4(.75,2,.5/32,4));
    assert.equal(pass.probeMap1,image);
    assert.deepEqual(pass.probeData1,new vec4(.25,1.25,.125,2));
    assert.equal(uploads.length,1);
    state.probes.sky=()=>({asset:'custom',edge:16,mips:4});
    bind(state,item,pass,node,false);
    assert.equal(pass.probeMap1,'custom');
    state.probes=undefined;
    for(const delta of [{mips:4},{mips:0},{edge:3},{edge:128},{pixels:'AA=='}]){
        state.doc.forward.reflectionAtlas={...atlas,...delta};
        assert.throws(()=>bind(state,{},pass,node,true),/Invalid environment/);
    }
    assert.equal(uploads.length,1);
});

test('Reflected mesh winding maps renderer-list culling and stencil sides consistently',()=>{
    const {draw,restore}=runtimeSlice('function restoreListState(','function stencil(',{
        vec2:class {},CullMode:{Front:'F',Back:'B'},Camera:{depthStencilRenderTargetSupported:()=>true},
        StencilFace:{FrontAndBack:0},StencilFunction:{Equal:'equal',Greater:'greater'},StencilOperation:{},
        result:'({draw:applyListState,restore:restoreListState})'
    });
    const pass={twoSided:true,cullMode:'F',stencilState:{}},item={pass};
    const stencilState={enabled:true,compareFunctionFront:3,compareFunctionBack:5};
    for(const [cullingMode,mode,compare] of [[1,'B','greater'],[2,'F','equal']]){
        draw(item,{mask:10,rasterState:{cullingMode},stencilState});
        assert.equal(pass.cullMode,mode);
        assert.equal(pass.twoSided,false);
        assert.equal(pass.stencilState.stencilCompareFunction,compare);
        draw(item,{mask:8,stencilState});
        assert.equal(pass.stencilState.stencilCompareFunction,compare);
        pass.twoSided=true;
    }
    pass.cullMode='F';
    draw(item,{mask:2,rasterState:{cullingMode:1}});
    restore(item);
    assert.equal(pass.twoSided,true);
    assert.equal(pass.cullMode,'F');
    assert.throws(()=>draw(item,{mask:10,rasterState:{cullingMode:0},stencilState}),/one stencil rule/);
});

test('Custom Function light colors track main-light selection, culling masks and scene changes',()=>{
    const {q,v}=M;
    const frame=polyForward(M,{limit:4,sky:[]},q);
    const lamp=(intensity,mask)=>({light:{enabled:true,type:'Directional',color:{r:.5,g:.25,b:1},intensity,mask},
        pose:{q:q(0,0,0,1),p:v()}});
    const a=lamp(1,1),b=lamp(2,-1),target={layer:0};
    const state={lamps:new Set([a,b]),active:()=>true,world:n=>n.pose,harmonics:{}},pass={},item={};
    const inverse={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};
    function read(){
        frame.begin(state,inverse);frame.spatial(item,pass,false,{sunRadiance:true},target);
        const {x,y,z,w}=pass.sunRadiance;
        return [x,y,z,w];
    }
    assert.deepEqual(read(),[1,.5,2,1]);
    state.harmonics.explicitSun={$node:a};
    assert.deepEqual(read(),[.5,.25,1,1]);
    const old=pass.sunRadiance;
    read();assert.equal(old,pass.sunRadiance);
    target.layer=31;
    assert.deepEqual(read(),[.5,.25,1,0]);
    a.light.mask|=1<<31;
    assert.deepEqual(read(),[.5,.25,1,1]);
    a.light.color.r=1;
    assert.deepEqual(read(),[1,.25,1,1]);
    a.light.enabled=false;
    assert.deepEqual(read(),[1,.5,2,1]);
    state.lamps.clear();
    assert.deepEqual(read(),[0,0,0,0]);
    assert.equal('sunDirection' in pass,false);
});

test('Secondary UVs survive a non-aligned byte range and partial skinned uploads',()=>{
    const input=Buffer.alloc(8*3+5,0);
    for(const [i,value] of [.25,.03125,.65,-.25,.8125,1.7].entries())input.writeFloatLE(value,3+i*4);
    const uv1=input.subarray(3,3+24);
    const mesh={v:new Uint8Array(40+14*3),i:new Uint8Array([0,0,1,0,2,0]),uv1,
        color32:Uint8Array.of(255,0,16,255,0,200,0,15,0,0,255,128),tangent:Uint8Array.from([127,0,0,127,127,0,0,127,127,0,0,127])};
    const decoded=polyDecode(mesh,v=>v,null,true);
    const pack=runtimeSlice('function skinVertices(','function sameUV(',{result:'skinVertices'});
    decoded.skin={bones:new Uint8Array(12),weights:new Float32Array(12)};
    decoded.skin.bones[4]=12;decoded.skin.weights[4]=.5;
    const a=pack(decoded),b=pack(decoded,decoded.vertices,8,24);
    assert.equal(a.length,66);
    assert.deepEqual(Array.from(b),Array.from(a.slice(22)));
    assert.deepEqual(Array.from(b.slice(8,12)),[Math.fround(.65),-.25,1,0]);
    assert.equal(b[15],200/255);assert.equal(b[18],12.5);
    assert.throws(()=>polyDecode({...mesh,uv1:uv1.subarray(4)},x=>x),/secondary UV count/);
    input.writeFloatLE(Infinity,3);
    assert.throws(()=>polyDecode(mesh,x=>x),/Bad secondary UV/);
});

test('A renderer samples the right atlas across scene changes, remaps and lighting disable',()=>{
    const {q}=M;
    const frame=polyForward(M,{limit:0,sky:[[.125,.25,.5,1]]},q);
    const pass={},item={},calls=[],texture=(_doc,id,item,key)=>{calls.push([id,key]);pass[key]=id};
    const values=v=>[v.x,v.y,v.z,v.w];
    let entry=null;
    const state={doc:{illumination:{lightmaps:[{color:'studio',factor:34.493242,power:2.2}]}},
        scenes:{of:()=>({entry})}};
    const n={raw:{lightmapIndex:0,lightmapST:[.5,.25,.03125,.125]}};
    const apply=(swap=false)=>frame.baked(state,item,pass,n,swap,texture);
    apply(true);
    assert.equal(pass.bakeTex,'studio');
    assert.equal(pass.bakeDir,null);assert.deepEqual(values(pass.bakeInfo),[34.493242,2.2,0,0]);
    assert.deepEqual(values(pass.bakeST),n.raw.lightmapST);
    assert.equal(pass.sky0.y,.25);
    apply();apply();assert.equal(calls.length,2);
    entry={illumination:{directional:true,lightmaps:[{color:'hall',direction:'hall-dir',factor:2,power:0},null]}};
    apply();
    assert.equal(pass.bakeTex,'hall');assert.equal(pass.bakeDir,'hall-dir');
    assert.deepEqual(values(pass.bakeInfo),[2,0,1,0]);
    n.lightmapST=[1,1,0,0];apply();
    assert.equal(calls.length,4);
    assert.deepEqual(values(pass.bakeST),[1,1,0,0]);
    n.lightmapIndex=1;apply();
    assert.deepEqual(values(pass.bakeInfo),[0,0,0,0]);
    assert.equal(pass.bakeTex,null);assert.equal(pass.bakeDir,null);
    n.lightmapIndex=0;apply();
    entry.illumination.directional=false;apply();
    assert.deepEqual(values(pass.bakeInfo),[2,0,0,0]);
    assert.equal(pass.bakeDir,null);
    n.lightmapIndex=-1;apply();
    assert.equal(pass.bakeTex,null);
    n.lightmapIndex=65534;apply(true);
    assert.deepEqual(values(pass.bakeInfo),[0,0,0,0]);
});

test('Mesh graph bounds use the renderer and follow moved and overridden boxes',()=>{
    const s=scene(),n=s.map[1],p=n.parts[0],apply=host(),item={pass:{}};
    const graph=s.doc.panelShaders.sg3;
    graph.parameters=['Min','Max','Size'].map(k=>['edge'+k,'bounds'+k,'bounds'+k,3]);
    const draw=swap=>apply(s,item,n,null,null,null,swap,p);
    n.fixedBox={min:M.v(-1,-1,-1),max:M.v(1,1,1),size:M.v(2,2,2)};
    draw(true);
    assert.equal(item.pass.edgeMin.z,-1);assert.equal(item.pass.edgeMax.y,1);
    const original=item.pass.edgeSize;
    draw(false);assert.equal(item.pass.edgeSize,original);
    n.fixedBox={min:M.v(-1,2,3),max:M.v(1,8,10),size:M.v(2,6,7)};
    draw(false);assert.equal(item.pass.edgeSize.z,7);
});
