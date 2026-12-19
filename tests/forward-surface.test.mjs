import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

test('Retained keyword names only select texture passes for shaders which consume them',()=>{
    const keywords=['_EMISSION','_NORMALMAP','_METALLICGLOSSMAP'];
    const name='Custom/Coated';
    const part={materialId:1,name:'Copper',lit:true,basicForward:true,metallic:.45,roughness:.3,color:[1,.4,.2,1]};
    const s=polyScene({v:1,materialOps:true,forwardShaders:{[name]:true},materialSchemas:{
        [name]:{_Color:'v',_MainTex:'t',_Glossiness:'f',_Metallic:'f'}},
        materialDefaults:{1:{shader:name,keywords}},nodes:[
            {id:1,kind:'MeshRenderer',parts:[{...part,mesh:'cube'}]},
            {id:2,kind:'MeshRenderer',parts:[{...part,mesh:'cube'}]}]},[]);
    const n=s.map[1],p=n.parts[0],material=s.call('Renderer','get_material',s.component(n,'Renderer'),[]);
    const call=(op,...a)=>s.call('Material',op,material,a);
    const find=name=>s.call('Shader','Find',null,[name]);
    for(const kw of keywords)assert.equal(call('IsKeywordEnabled',kw),1);
    assert.equal(call('HasProperty','_EmissionMap'),0);
    assert.equal(call('HasProperty','_Color'),1);
    assert.equal(p.lit,true);
    assert.equal(p.pbr,false);
    assert.equal(p.channels,0);
    assert.equal(p.metallic,.45);
    call('SetFloat','_Glossiness',.8);
    assert.ok(Math.abs(p.roughness-.2)<1e-6);
    call('set_shader',find('Universal Render Pipeline/Lit'));
    assert.equal(p.lit,true);
    assert.equal(p.pbr,true);
    assert.equal(p.channels,7);
    const shared=s.call('Renderer','get_sharedMaterial',s.component(s.map[2],'Renderer'),[]);
    assert.notEqual(material,shared);
    assert.equal(shared.channels,0);
    assert.equal(shared.pbr,false);
    call('set_shader',find(name));
    assert.equal(p.pbr,false);
    assert.equal(p.channels,0);
    call('EnableKeyword','_ALPHATEST_ON');
    assert.equal(p.pbr,false);
    assert.equal(call('IsKeywordEnabled','_ALPHATEST_ON'),1);
});
