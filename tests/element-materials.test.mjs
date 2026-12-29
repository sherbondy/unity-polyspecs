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
