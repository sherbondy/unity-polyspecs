import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneFactory as polyScene} from '../tools/runtime.mjs';

function scene(){
    const nodes=[{id:1,name:'Walls',scene:0,lightmapIndex:0,parts:[{color:[1,1,1,1]}]},
        {id:2,name:'Tower',scene:1,lightmapIndex:0,parts:[{color:[1,1,1,1]}]},
        {id:3,name:'Hills',scene:2,lightmapIndex:1,parts:[{color:[1,1,1,1]}]}];
    const warm={color:'day',factor:34,power:2.2,direction:'sky',mask:'shade'};
    const cold={color:'night',factor:2,power:0};
    const exterior={color:'outside',factor:7,power:1};
    const scenes=[[warm],[cold],[cold,exterior]].map((maps,index)=>({
        name:'Map'+index,index,dt:.02,illumination:{directional:true,lightmaps:maps}
    }));
    const s=polyScene({v:1,dt:.02,nodes,scenes,lightmapAccess:true},[]);
    const table=(key,...args)=>s.call('LightmapSettings',key,null,args);
    const data=(record,key,...args)=>s.call('LightmapData',key,record,args);
    const read=()=>table('get_lightmaps');
    const level=(key,...args)=>s.call('SceneManagement.SceneManager',key,null,args);
    const load=(index,single=false)=>{level('LoadScene',index,+!single);s.tick(0)};
    const unload=index=>{level('UnloadSceneAsync',index);s.tick(.02);s.tick(.02)};
    const find=name=>s.nodes.find(n=>n.name===name&&!n.dead);
    const renderer=(name,key,...args)=>s.call('Renderer',key,{$node:find(name)},args);
    return {s,table,data,read,level,load,unload,find,renderer};
}

test('LightmapSettings copies arrays and records, preserves texture references and decodes each map independently',()=>{
    const {s,table,data,read}=scene();
    const a=read(),b=read();
    assert.equal(a.length,1);
    assert.notEqual(a,b);assert.notEqual(a[0],b[0]);
    assert.equal(a[0].lightmapColor,b[0].lightmapColor);
    for(const [key,id] of [['lightmapColor','day'],['lightmapDir','sky'],['shadowMask','shade']])
        assert.equal(data(a[0],'get_'+key),s.visual.texture(id));
    assert.equal(table('get_lightmapsMode'),1);
    table('set_lightmapsMode',0);
    assert.equal(table('get_lightmapsMode'),0);
    assert.equal(s.lightmaps.directional,false);
    const entry=data(null,'.ctor');
    for(const name of ['lightmapColor','lightmapDir','shadowMask']){
        assert.equal(data(entry,'get_'+name),null);
        data(entry,'set_'+name,a[0][name]);
    }
    const maps=[entry,b[0]];
    table('set_lightmaps',maps);
    maps.length=1;
    data(entry,'set_lightmapColor',s.visual.texture('new'));
    assert.equal(read().length,2);
    assert.equal(read()[0].lightmapColor.id,'day');
    assert.equal(s.lightmaps.lookup(1).factor,34);
    assert.equal(s.lightmaps.lookup(1).power,2.2);
    table('set_lightmaps',maps);
    assert.equal(s.lightmaps.lookup(0).color,'new');
    assert.equal(s.lightmaps.lookup(0).factor,1);
    assert.equal(s.lightmaps.lookup(1),undefined);
    table('set_lightmaps',[]);
    assert.equal(read().length,0);
});

test('Additive lightmap indices are global, stable on activation, reusable and reference counted',()=>{
    const {s,read,level,load,unload,renderer}=scene();
    const ids=()=>Array.from(read(),m=>m.lightmapColor?.id);
    const entry=name=>renderer(name,'get_lightmapIndex');
    assert.equal(entry('Walls'),0);
    load(1);
    assert.deepEqual(ids(),['day','night']);
    assert.equal(entry('Tower'),1);
    load(2);
    assert.deepEqual(ids(),['day','night','outside']);
    assert.equal(entry('Hills'),2);
    assert.equal(level('SetActiveScene',level('GetSceneByName','Map2')),1);
    assert.deepEqual(ids(),['day','night','outside']);
    renderer('Walls','set_lightmapIndex',2);
    assert.equal(entry('Walls'),2);
    unload(1);
    assert.equal(s.scenes.loaded.length,2);
    assert.deepEqual(ids(),['day','night','outside']);
    unload(0);
    assert.deepEqual(ids(),[undefined,'night','outside']);
    assert.equal(entry('Hills'),2);
    load(0);
    assert.deepEqual(ids(),['day','night','outside']);
    load(1,true);
    assert.deepEqual(ids(),['night']);
    assert.equal(entry('Tower'),0);
});
