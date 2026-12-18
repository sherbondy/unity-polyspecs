import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {polyMath,polyScene,pkg} from '../tools/runtime.mjs';

const M=polyMath();
const parameters=[
    ['psParam0','_Wind','value',3],
    ['psParam1','_Intensity','value',1],
    ['psParam2','_NormalMap','normal',0],
    ['psParam3','time','time',4],
    ['psParam4','position','position',3],
    ['psParam5','lightBuffer0','light',0],
    ['psParam6','_CameraSortingLayerTexture','back',0]
];
function scene(){
    const shader={materialId:0,name:'Leaves',color:[1,1,1,1],values:{'@_Wind':[1,2,3,0],'@_Intensity':.25},vectors:['@_Wind']};
    return polyScene({v:1,paints:{0:shader},panelShaders:{sg0:{parameters}},nodes:[1,2].map(id=>({
        id,paint:0,shader:'sg0',kind:'SpriteRenderer',p:[id,0,0],parts:[{color:[0,1,0,.4],texture:'sprite'}]
    }))},[]);
}
function pass(){
    const host={
        vec4:class{constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}},
        TextureFormat:{RGBA8Unorm:0},
        ProceduralTextureProvider:{createWithFormat:()=>({control:{setPixels(){}}})}
    };
    return vm.runInNewContext(readFileSync(resolve(pkg,'Runtime~/panelPass.js'),'utf8')+';polyPanelPass',host)
        (M,'blank',(_,id,item,slot)=>{item.pass[slot]=id});
}
test('Graph paint shares the source material and keeps per-sprite tint separate',()=>{
    const s=scene(),a=s.map[1],b=s.map[2];
    const r=(n,method,...args)=>s.call('Renderer',method,s.component(n,'Renderer'),args);
    const shared=r(a,'get_sharedMaterial');
    assert.equal(shared,r(b,'get_sharedMaterial'));
    assert.equal(s.call('Material','GetVector',shared,['_Wind']).z,3);
    s.call('Material','SetFloat',shared,['_Intensity',2]);
    assert.equal(s.visual.property(b.paint,'_Intensity'),2);
    const clone=r(b,'get_material');
    s.call('Material','SetFloat',clone,['_Intensity',.125]);
    assert.equal(s.visual.property(a.paint,'_Intensity'),2);
    assert.equal(s.visual.property(b.paint,'_Intensity'),.125);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    s.call('MaterialPropertyBlock','SetVector',block,['_Wind',M.q(4,1,2,0)]);
    r(a,'SetPropertyBlock',block);
    assert.equal(s.visual.property(a.paint,'_Wind').x,4);
    assert.equal(s.visual.property(b.paint,'_Wind').x,1);
    assert.equal(a.parts[0].color.a,.4);
    assert.equal(a.parts[0].texture,'sprite');
    r(a,'SetPropertyBlock',null);
    assert.equal(s.visual.property(a.paint,'_Wind').x,1);
    s.dispose(b);assert.equal(clone.users.size,0);
});
test('Parameter uploads follow transform, time, texture, light and material changes',()=>{
    const s=scene(),a=s.map[1],apply=pass(),item={pass:{}},maps={lightBuffer0:'glow'};
    const draw=(texture,swap=false)=>apply(s,item,a,{normal:texture},maps,'scene',swap);
    draw('normal',true);
    const p=item.pass;
    assert.equal(p.psParam0.y,2);assert.equal(p.psParam1.x,.25);
    assert.equal(p.psParam2,'normal');assert.equal(p.psParam4.x,1);
    assert.equal(p.psParam5,'glow');assert.equal(p.psParam6,'scene');
    const original=p.psParam0;
    s.move(a,M.v(3,4,5));s.tick(.05);draw('normal2');
    assert.equal(p.psParam0,original);
    assert.equal(p.psParam2,'normal2');assert.equal(p.psParam3.x,.05);
    assert.equal(p.psParam4.z,5);
    s.call('Material','SetVector',a.paint.material,['_Wind',M.q(-1,0,4,0)]);
    draw(null);assert.equal(p.psParam0.x,-1);
    assert.equal(item.shaderMaps.psParam2,undefined,'late texture callback cannot overwrite neutral');
});

test('Shader defaults restore infinite and NaN lanes without sharing mutable arrays between scenes',()=>{
    const values={'@_Wind':[0,3,0,0],'@_Strength':0};
    const data={values,numericLanes:[['@_Wind',0,-1],['@_Wind',2,0],['@_Wind',3,1],['@_Strength',-1,-1]]};
    const doc={v:1,materialOps:true,materialDefaults:{0:data},paints:{0:{
        materialId:0,name:'Leaves',color:[1,1,1,1],vectors:['@_Wind']}},
        nodes:[{id:1,paint:0,kind:'MeshRenderer',parts:[{color:[1,1,1,1]}]}]};
    for(let i=0;i<2;i++){
        const s=polyScene(doc,[]),m=s.call('Renderer','get_sharedMaterial',s.component(s.map[1],'Renderer'),[]);
        const wind=s.call('Material','GetVector',m,['_Wind']);
        assert.deepEqual([wind.x,wind.y,wind.z,wind.w],[-Infinity,3,NaN,Infinity]);
        assert.equal(s.call('Material','GetFloat',m,['_Strength']),-Infinity);
        assert.deepEqual(values['@_Wind'],[0,3,0,0]);
        assert.equal(values['@_Strength'],0);
    }
});

function brushScene(ops=true){
    const slot=(id,angle)=>({id,paint:2,shader:angle?'stripe':'leaf',kind:angle?'Tilemaps.TilemapRenderer':'SpriteRenderer',
        p:[id,0,0],parts:[{color:[0,1,0,1],texture:'sprite'}]});
    const graph=(key,scale)=>({parameters:[[key,'_Weight','value',1]],defaults:{
        transparent:true,values:{'@_Weight':scale}}});
    return polyScene({v:1,materialOps:ops,
        paints:{2:{materialId:2,shader:'Leaf',name:'Brush',color:[1,1,1,1],values:{'@_Weight':7}}},
        panelShaders:{leaf:graph('ps0',1),stripe:graph('ps1',1),pool:graph('ps2',2),wave:graph('ps3',2)},
        spriteShaders:{
            Leaf:{sprite:{shader:'leaf',lit2D:true},batch:{shader:'stripe',lit2D:true}},
            Pool:{sprite:{shader:'pool',readsBackdrop:true},batch:{shader:'wave',readsBackdrop:true}}
        },nodes:[slot(1,false),slot(2,true),slot(3,false)]},[]);
}
test('One shared sprite graph selects a different vertex layout for tile batches without material reflection',()=>{
    const s=brushScene(false);
    const [a,b]=[s.map[1],s.map[2]];
    assert.equal(a.paint.material,b.paint.material);
    assert.equal(a.paint.view.shader,'leaf');
    assert.equal(b.paint.view.shader,'stripe');
    s.call('Material','SetFloat',a.paint.material,['_Weight',3]);
    const draw=pass(),item={pass:{}};
    draw(s,item,b,{},null,null,true);
    assert.equal(item.pass.ps1.x,3);
    draw(s,item,a,{},null,null,true);
    assert.equal(item.pass.ps0.x,3);
});
test('Changing a sprite shader swaps lighting, backdrop and uniforms while preserving the instance and vertex color',()=>{
    const s=brushScene(),[a,b,c]=[s.map[1],s.map[2],s.map[3]];
    const r=(n,method,...args)=>s.call('Renderer',method,s.component(n,'Renderer'),args);
    const shared=r(a,'get_sharedMaterial'),local=r(c,'get_material');
    assert.equal(shared,b.paint.material);
    assert.notEqual(local,shared);
    const pool=s.call('Shader','Find',null,['Pool']);
    assert.equal(pool.name,'Pool');
    assert.notEqual(pool.supported,false);
    assert.equal(s.call('Shader','Find',null,['NotInTheProject']),null);
    const fresh=s.call('Material','.ctor',null,[pool]);
    assert.equal(s.call('Material','GetFloat',fresh,['_Weight']),2);
    s.call('Material','set_shader',shared,[pool]);
    assert.equal(a.paint.view.shader,'pool');
    assert(!a.paint.view.lit2D&&a.paint.view.readsBackdrop);
    assert.equal(b.paint.view.shader,'wave');
    assert.equal(c.paint.view.shader,'leaf');
    assert(c.paint.view.lit2D&&!c.paint.view.readsBackdrop);
    assert.equal(a.parts[0].color.g,1);
    assert.equal(a.parts[0].texture,'sprite');
    assert.equal(a.raw.shader,'leaf');
    const item={pass:{}},draw=pass();
    draw(s,item,a,{},null,null,true);
    assert.equal(item.pass.ps2.x,7);
    r(a,'set_sharedMaterial',fresh);
    draw(s,item,a,{},null,null,false);
    assert.equal(item.pass.ps2.x,2);
    s.call('Material','set_shader',fresh,[s.call('Shader','Find',null,['Sprites/Default'])]);
    assert(!a.paint.view.shader&&!a.paint.view.lit2D&&!a.paint.view.readsBackdrop);
    assert.equal(b.paint.view.shader,'wave');
    r(a,'set_sharedMaterial',local);
    assert.equal(a.paint.view.shader,'leaf');
});
