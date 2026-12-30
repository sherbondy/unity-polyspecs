import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.';
const graph={parameters:[
    ['u0','uiRender','uiRender',4],['u1','uiColor','uiColor',4],['u2','_State','value',1],
    ['u3','_Icon','texture',0],['u4','_Highlight','color',4],['u5','screenSize','screenSize',2],
    ['u6','_CameraOpaqueTexture','opaque',0],['u7','_CameraSortingLayerTexture','back',0]
]};
function view(extra={},first={},second={}) {
    const authored={asset:{$material:{materialId:1}}};
    const root={rect:[0,0,320,180],children:[{rect:[0,0,140,38],name:'home',opacity:.8,unityMaterial:authored,
        background:[.2,.3,.4,.5],...first},{rect:[0,40,120,54],name:'shop',unityMaterial:authored,background:[1,1,1,1],...second}]};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelSurfaces:true,
        panelMaterials:true,styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        aspect:16/9,viewportWidth:1280,ortho:1,valueContracts:true,paints:{1:{materialId:1,name:'Card',
            shader:'Button',color:[1,1,1,1],values:{'@_State':2,'@_Highlight':[.25,.25,1,1]}}},
        panelShaders:{sg0:graph},spriteShaders:{Button:{sprite:{shader:'sg0'}}},...extra,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:320,height:180,root}}}]},[]);
    const [a,b]=s.map[1].document.root.children;
    const set=(e,definition,keyword=0)=>s.call(api+'IStyle','set_unityMaterial',e.style,[
        {$type:api+'StyleMaterialDefinition',$struct:true,m_Keyword:keyword,m_Value:definition}]);
    const inline=e=>s.call(api+'IStyle','get_unityMaterial',e.style,[]);
    const get=e=>s.call(api+'IResolvedStyle','get_unityMaterial',e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();
    return {s,a,b,set,inline,get,tick};
}

test('StyleMaterialDefinition separates the inline value, resolved paint and original material',()=>{
    const {s,a,b,set,inline,get,tick}=view();
    const m=get(a).m_Material;
    assert.equal(inline(a).m_Keyword,1);
    assert.equal(m,get(b).m_Material);
    assert.equal(a.node.paint.view.shader,'sg0');
    assert.equal(m.users.size,2);
    const v=get(a);
    v.propertyValues=[{name:'_State',type:0,packedValue:{x:4}}];
    set(a,v);tick();
    assert.equal(inline(a).m_Keyword,0);
    assert.equal(s.visual.property(a.node.paint,'_State'),4);
    s.call('Material','SetFloat',m,['_State',1]);
    assert.equal(s.visual.property(a.node.paint,'_State'),4);
    assert.equal(s.visual.property(b.node.paint,'_State'),1);
    set(a,null,3);tick();
    assert.equal(get(a).m_Material,null);
    assert.equal(m.users.size,1);
    assert.equal(a.node.paint,null);
    set(a,null,1);tick();
    assert.equal(get(a).m_Material,m);
    assert.equal(s.visual.property(a.node.paint,'_State'),1);
    assert.equal(m.users.size,2);
});

test('Panel shader input tracks element opacity, dimensions, image state and per-draw overrides',()=>{
    const {s,a,b,get,set,tick}=view();
    const env={vec4:class{constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}},
        TextureFormat:{RGBA8Unorm:0},ProceduralTextureProvider:{createWithFormat:()=>({control:{setPixels(){}}})}};
    const apply=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/panelPass.js','utf8')+
        ';polyPanelPass',env)(polyMath(),'blank',(_,id,item,slot)=>{item.pass[slot]=id});
    const v=get(a);
    v.propertyValues=[
        {name:'_State',type:0,packedValue:{x:3}},
        {name:'_Icon',type:3,textureValue:{$type:'Texture2D',id:'badge'}},
        {name:'_Highlight',type:2,packedValue:{x:0,y:.5,z:1,w:.8}}
    ];
    set(a,v);tick();
    const item={pass:{}};
    apply(s,item,a.node,null,null,null,true);
    const u=item.pass;
    assert.deepEqual(Object.values(u.u0),[0,.8,140,38]);
    assert.deepEqual(Object.values(u.u1),[.2,.3,.4,.5]);
    assert.equal(u.u2.x,3);assert.equal(u.u3,'badge');
    assert.deepEqual(Object.values(u.u4),[0,.5,1,.8]);
    assert.deepEqual(Object.values(u.u5),[1280,720,0,0]);
    const black=u.u6,back={sort:1},opaque={scene:2};
    assert.equal(black,u.u7);
    apply(s,item,a.node,null,null,back,false,null,opaque);
    assert.equal(u.u6,opaque);assert.equal(u.u7,back);
    apply(s,item,a.node,null,null,back,false);
    assert.equal(u.u6,black);assert.equal(u.u7,back);
    apply(s,item,b.node,null,null,null,false);
    assert.equal(u.u2.x,2);assert.notEqual(u.u3,'badge');
    assert.equal(u.u0.y,1);
    s.toolkit.surfaces.paintMaterial(b,b.node,true,[1,1,1,1],.75,18,20);
    apply(s,item,b.node,null,null,null,false);
    assert.deepEqual(Object.values(u.u0),[1,.75,18,20]);
});

test('Authored overrides preserve float and vector data when an inline style is released',()=>{
    const {a,s,get,set,tick}=view({},{unityMaterial:{asset:{$material:{materialId:1}},
        values:[['_State',0,[5,0,0,0]],['_Size',1,[19,22,0,0]]]}});
    const old=get(a);
    assert.equal(s.visual.property(a.node.paint,'_State'),5);
    assert.equal(s.visual.property(a.node.paint,'_Size').y,22);
    set(a,null,3);tick();
    set(a,null,1);tick();
    assert.equal(get(a).m_Material,old.m_Material);
    assert.equal(s.visual.property(a.node.paint,'_Size').x,19);
});

const shaderContext=()=>{
    const env={vec4:class{constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}},
        TextureFormat:{RGBA8Unorm:0},ProceduralTextureProvider:{createWithFormat:()=>({control:{setPixels(){}}})}};
    const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/panelPass.js','utf8');
    const {polyPanelPass,polyPanelStream}=runInNewContext(source+';({polyPanelPass,polyPanelStream})',env);
    return {pass:polyPanelPass(polyMath(),'white',(_,id,item,k)=>{item.pass[k]=id}),stream:polyPanelStream};
};

test('UI shader globals are live, typed, scoped to external ports and overridden per draw',()=>{
    const parameters=[
        ['u0','_State','value',1,null,null,null,1],['u1','_Icon','texture',0,0,null,null,1],
        ['u2','_Highlight','color',4,null,null,null,1],['u3','_State','value',1],
        ['u4','_Mode','value',1,null,null,null,1]
    ];
    const {s,a,b,set,get,tick}=view({panelShaders:{sg0:{parameters}}});
    const {pass}=shaderContext();
    const u={samplers:{u1:{}}},item={pass:u};
    const draw=(v=a,swap=false)=>pass(s,item,v.node,null,null,null,swap);
    const setGlobal=(kind,name,x)=>s.call('Shader','SetGlobal'+kind,null,[name,x]);
    draw(a,true);assert.equal(u.u0.x,2);assert.equal(u.u1,'white');
    assert.deepEqual(u.samplers.u1,{});
    setGlobal('Vector','_State',{x:77,y:2,z:5,w:8});
    setGlobal('Float','_State',0);
    setGlobal('Integer','_Mode',4);
    setGlobal('Texture','_Icon',{$type:'Texture2D',id:'icon'});
    setGlobal('Color','_Highlight',{r:.5,g:.5,b:.25,a:1});
    draw();
    assert.equal(u.u0.x,0);assert.equal(u.u1,'icon');assert.equal(u.u3.x,2);
    assert.deepEqual(Object.values(u.u2),[.5,.5,.25,1]);assert.equal(u.u4.x,4);
    const def=get(a);
    def.propertyValues=[{name:'_State',type:0,packedValue:{x:5}},{name:'_Icon',type:3,textureValue:null}];
    set(a,def);tick();setGlobal('Float','_State',3);draw();
    assert.equal(u.u0.x,5);assert.equal(u.u1,'white');
    draw(b);assert.equal(u.u0.x,3);assert.equal(u.u1,'icon');
    setGlobal('Texture','_Icon',null);draw(b);
    assert.equal(u.u1,'white');
    const material=b.node.paint.material;
    s.call('Material','SetFloat',material,['_State',0]);
    setGlobal('Float','_State',2);
    draw(b);assert.equal(u.u0.x,0);
    s.call('Material','SetFloat',material,['_State',9]);
    draw(b);assert.equal(u.u0.x,9);
    draw(a);assert.equal(u.u0.x,5);
});

test('modified UI batches carry vertex colors, independent UV streams and the live material',()=>{
    const {s,a,set,get,tick}=view({panelMeshes:true,painter:true,buffers:true,
        panelShaders:{sg0:{...graph,panelUV:5,parameters:[...graph.parameters,['u8','uiStream','uiStream',1]]}}});
    const {pass,stream}=shaderContext();
    a.panel.extra=224;
    function write({ctx}){
        const entry=ctx.entries[0];
        for(let i=1;i<=3;i++){
            const buffer=s.call(api+'DrawData','GetUv'+i,{ctx,entry},[true]);
            for(let j=0;j<buffer.size;j++)s.buffers.put(buffer,j,{x:i,y:2*i,z:i+1,w:i+2});
        }
    }
    const original=get(a).m_Material;
    s.call(api+'VisualElement','AddMeshModifier',a,[{$nativeDelegate:write},false,5]);
    tick();
    const n=a.paint.nodes[0],source=n.parts[0].picture;
    assert.equal(original.users.size,2);
    assert.equal(n.paint.view.shader,'sg0');
    assert.equal(stream(source,0),source);
    const packed=stream(source,5);
    assert.equal(packed.base,12);assert.equal(packed.stride,20);
    assert.equal(packed.indices,source.indices);
    assert.deepEqual(Array.from(packed.vertices.slice(12,20)),[1,2,2,3,3,6,4,5]);
    const item={pass:{}};
    const draw=()=>pass(s,item,n,null,null,null,false);
    draw();assert.equal(item.pass.u8.x,1);
    assert.deepEqual(Object.values(item.pass.u0),[0,.8,140,38]);
    s.call('Material','SetFloat',original,['_State',7]);draw();assert.equal(item.pass.u2.x,7);
    set(a,null,3);tick();
    assert.equal(n.paint,null);assert.equal(original.users.size,1);
    set(a,null,1);tick();assert.equal(n.paint.material,original);
    assert.equal(original.users.size,2);
});

test('clipped UI quads reserve color before extra channels and interpolate all four components',()=>{
    const {stream}=shaderContext();
    const clip=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/clipping.js','utf8')+
        ';polyClipMesh');
    const v=[[-1,-1],[1,-1],[1,1],[-1,1]],planes=[1,0,0];
    planes.feather=[.5];
    const raw={vertices:v.flatMap(([x,y])=>[x,y,0,0,0,1,x,y]),indices:[0,1,2,0,2,3],
        channels:{uv1:v.map(([x,y])=>({x,y,z:2*x+3*y,w:42}))}};
    const packed=stream(raw,3),out=clip(packed,planes);
    assert.equal(out.stride,20);assert.ok(out.indices.length>0);
    for(let i=0;i<out.vertices.length;i+=out.stride){
        const t=out.vertices.slice(i,i+out.stride),[x,y]=t;
        assert.ok(x>=0);assert.equal(t[11],Math.min(1,2*x));
        assert.deepEqual(Array.from(t.slice(12)),[x,y,2*x+3*y,42,0,0,0,0]);
    }
});

test('USS material tokens retain shared references across attachment and selector changes',()=>{
    const plan=[['unityMaterial',[[6,{$material:{materialId:1}}]]]];
    const {s,a,b,get,inline,tick}=view({assets:[{name:'particles',type:api+'StyleSheet',
        fields:{declarations:[{$plan:plan}],rules:[{index:0,specificity:11,parts:[[0,'.live']]}]}}]},
        {unityMaterial:null});
    const sheet=s.decode({$asset:0});
    const material=get(b).m_Material;
    const classes=(name)=>s.call(api+'VisualElement',name,a,['live']);
    assert.equal(material.users.size,1);
    assert.equal(get(a).m_Material,null);
    classes('AddToClassList');
    const sheets=s.call(api+'VisualElement','get_styleSheets',a,[]);
    s.call(api+'VisualElementStyleSheetSet','Add',sheets,[sheet]);tick();
    assert.equal(get(a).m_Material,material);
    assert.equal(inline(a).m_Keyword,1);
    assert.equal(material.users.size,2);
    assert.equal(a.node.paint.material,material);
    assert.equal(a.node.paint.view.shader,'sg0');
    s.call('Material','SetFloat',material,['_State',9]);tick();
    assert.equal(s.visual.property(a.node.paint,'_State'),9);
    classes('RemoveFromClassList');tick();
    assert.equal(a.node.paint,null);
    assert.equal(material.users.size,1);
    classes('AddToClassList');tick();
    assert.equal(a.node.paint.material,material);
    assert.equal(material.users.size,2);
    s.call(api+'VisualElementStyleSheetSet','Remove',sheets,[sheet]);tick();
    assert.equal(a.node.paint,null);
    assert.equal(material.users.size,1);
});
