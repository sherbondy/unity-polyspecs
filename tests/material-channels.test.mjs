import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const standard='Standard',urp='Universal Render Pipeline/Lit';
function setup(shader=standard,raw={}){
    const materials={
        [standard]:{_Color:'v',_Glossiness:'f',_GlossMapScale:'f',_MainTex:'t'},
        [urp]:{_Color:'v',_BaseColor:'v',_BaseMap:'t',_MainTex:'t',_Smoothness:'f'}
    };
    const catalog={
        [standard]:[['_Color',0,0,'Color',1,1,1,1],['_Glossiness',3,0,'Finish',.5],['_GlossMapScale',3,0,'Scale',1]],
        [urp]:[['_Color',0,1,'Hidden',.25,0,0,1],['_BaseColor',0,256,'Base',0,0,1,1],
            ['_BaseMap',4,128,'Image'],['_MainTex',4,1,'Hidden'],['_Smoothness',3,0,'Finish',.375]]
    };
    const part={mesh:'cube',lit:true,color:[0,0,1,1],roughness:.625,materialId:1,texture:'image'};
    const scene=polyScene({v:1,materialOps:true,materialSchemas:materials,materialSlots:catalog,
        materialDefaults:{1:{shader,values:{'@_Color':[.25,0,0,1],'@_Glossiness':.125,'@_GlossMapScale':.75,
            '@_Smoothness':.375,'@_BaseMap_ST':[1,1,.5,.75],'@_MainTex_ST':[2,1,-1,.25]}}},
        nodes:[{id:1,kind:'MeshRenderer',parts:[part],...raw}]},[]);
    const obj=scene.map[1];
    const renderer=scene.component(obj,'Renderer');
    const on=(t,x)=>(method,...args)=>scene.call(t,method,x,args);
    const render=on('Renderer',renderer),m=render('get_sharedMaterial');
    const block=scene.call('MaterialPropertyBlock','.ctor',null,[]);
    const make=()=>scene.call('Material','.ctor',null,[m.shader]);
    return {scene,p:obj.parts[0],render,m,material:on('Material',m),block,prop:on('MaterialPropertyBlock',block),make,on};
}
test('Standard switches active smoothness without overwriting either float, including on clones',()=>{
    const {p,material:call,m,make,on}=setup();
    const gloss='_Glossiness',map='_GlossMapScale';
    assert.deepEqual([call('GetFloat',gloss),call('GetFloat',map)],[.125,.75]);
    call('SetFloat',map,.875);
    assert.equal(p.roughness,.875);
    call('EnableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.125);
    call('SetFloat',gloss,.25);
    assert.equal(p.roughness,.125);
    call('DisableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.75);
    call('EnableKeyword','_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A');
    assert.equal(p.roughness,.125);
    const dest=make(),edit=on('Material',dest);
    assert.deepEqual([edit('GetFloat',gloss),edit('GetFloat',map)],[.5,1]);
    edit('CopyPropertiesFromMaterial',m);
    edit('SetFloat',map,.625);
    assert.deepEqual([dest.roughness,edit('GetFloat',gloss),call('GetFloat',map)],[.375,.25,.875]);
});

test('A property block keeps independent shader names when it is detached, bound and read back',()=>{
    const {p,block,prop,material,render}=setup();
    prop('SetFloat','_Glossiness',.5);
    assert.equal(prop('HasFloat','_GlossMapScale'),0);
    assert.equal(prop('HasProperty','_Smoothness'),0);
    assert.equal(prop('GetFloat','_GlossMapScale'),0);
    prop('SetFloat','_GlossMapScale',.125);
    prop('SetColor','_Color',{r:1,g:0,b:0,a:1});
    prop('SetColor','_BaseColor',{r:0,g:1,b:0,a:1});
    render('SetPropertyBlock',block);
    prop('Clear');
    assert.deepEqual([p.color.r,p.color.g,p.roughness],[1,0,.5]);
    material('EnableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.875);
    render('GetPropertyBlock',block);
    assert.equal(prop('GetColor','_Color').r,1);
    assert.equal(prop('GetColor','_BaseColor').g,1);
    assert.equal(prop('HasColor','_MainColor'),0);
    assert.equal(prop('GetFloat','_Glossiness'),.5);
    render('SetPropertyBlock',null);
    assert.equal(p.roughness,.25);
});

test('URP hides the legacy color and map slots without aliasing them to the designated main inputs',()=>{
    const {material:call,p}=setup(urp);
    const red={r:1,g:0,b:0,a:1},green={r:0,g:1,b:0,a:1};
    call('SetColor','_Color',red);
    call('set_color',green);
    assert.equal(call('GetColor','_Color').r,1);
    assert.equal(call('GetColor','_BaseColor').g,1);
    assert.equal(p.color.g,1);
    call('SetTextureOffset','_MainTex',{x:.125,y:.25});
    assert.equal(call('get_mainTextureOffset').x,.5);
    call('set_mainTextureOffset',{x:.375,y:-1});
    assert.equal(call('GetTextureOffset','_MainTex').x,.125);
    assert.deepEqual(Array.from(p.uv),[1,1,.375,-1]);
    call('EnableKeyword','_METALLICSPECGLOSSMAP');
    assert.equal(p.roughness,.625);
});

test('Indexed overrides can change the inactive property without interfering with the active channel',()=>{
    const {p,material,block,prop,render}=setup(standard,{block:{'@_GlossMapScale':.0625,roughness:.9375}});
    material('SetFloat','_Glossiness',.75);
    assert.equal(p.roughness,.25);
    material('EnableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.9375);
    prop('SetFloat','_Glossiness',.875);
    render('SetPropertyBlock',block,0);
    assert.equal(p.roughness,.25);
    material('DisableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.125);
    render('SetPropertyBlock',null,0);
    assert.equal(p.roughness,.25);
});

test('Inactive inputs with the same render channel keep separate scalar, integer and vector values',()=>{
    const {p,block,prop,render,material}=setup();
    for(const [name,value] of [['_Glossiness',.4],['_GlossMapScale',.8]]){
        prop('SetFloat',name,value);
        prop('SetInteger',name,value*10);
        prop('SetVector',name,{x:1,y:value,z:2,w:3});
    }
    assert.equal(prop('HasFloat','_Smoothness'),0);
    assert.equal(prop('HasInteger','_Smoothness'),0);
    render('SetPropertyBlock',block);
    prop('Clear');
    render('GetPropertyBlock',block);
    for(const [name,value] of [['_Glossiness',.4],['_GlossMapScale',.8]]){
        assert.equal(prop('GetFloat',name),value);
        assert.equal(prop('GetInteger',name),value*10);
        assert.equal(prop('GetVector',name).y,value);
    }
    assert.equal(p.roughness,1-.4);
    material('EnableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,1-.8);
});

test('Animated overrides and a render pass read the same active and dormant inputs by name',()=>{
    const {scene,p,m,material}=setup();
    const property=scene.visual.property;
    property(p,'_GlossMapScale',.5);
    property(p,'_Glossiness',.625);
    assert.deepEqual([p.roughness,property(p,'_GlossMapScale'),property(p,'_Glossiness')],[.375,.5,.625]);
    assert.deepEqual([material('GetFloat','_Glossiness'),material('GetFloat','_GlossMapScale')],[.125,.75]);
    material('EnableKeyword','_METALLICGLOSSMAP');
    assert.equal(p.roughness,.5);
    const color={r:.125,g:.5,b:.75,a:1};
    material('set_color',color);
    assert.equal(property({material:m},'_Color').b,.75);
    property(p,'_Color',{r:.5,g:1,b:.625,a:1});
    assert.equal(property(p,'_Color').b,.625);
    assert.equal(material('get_color').b,.75);
});
