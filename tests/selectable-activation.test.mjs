import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    const node=(id,parent,control)=>({id,parent,name:'Option '+id,kind:'UI.Image',
        ui:{base:1,anchor:[0,0],pivot:[.5,.5],size:[16,16],ray:true,control}});
    const choice={type:'UI.Toggle',target:1,graphic:2,value:1,toggleTransition:1};
    const s=polyScene({v:1,ui:true,choices:true,canvasApi:true,nodes:[
        node(1,0,choice),node(2,1),node(3,0)
    ]},[]);
    const one=s.map[1];
    const copy=()=>s.call('Object','Instantiate',null,[one.components.GameObject]).$node.control;
    return {s,toggle:one.control,copy};
}

test('Instantiating a Toggle preserves a cleared mark and a reassigned external graphic',()=>{
    const {s,toggle,copy}=fixture();
    const original=s.component(s.map[2],'UI.Graphic');
    assert.equal(toggle.graphic,original);
    const first=copy();
    assert(first.graphic!==original);
    assert.equal(first.graphic.$node.parent,first.$node.id);
    toggle.graphic=null;
    assert.equal(copy().graphic===null,true);
    toggle.graphic=s.component(s.map[3],'UI.Graphic');
    assert.equal(copy().graphic,toggle.graphic);
    assert.equal(first.graphic.$node.parent,first.$node.id);
});

test('Selectable resolves its default target at the first activation only',()=>{
    const s=polyScene({v:1,ui:true,layout:true,canvasApi:true,pictures:true,meshes:true,graphicMeshes:true,types:{$factory:{}},
        nodes:[{id:1},{id:2},{id:3},{id:4}]},[]);
    const obj=id=>s.map[id].components.GameObject;
    const add=(id,type)=>s.call('GameObject','AddComponent',obj(id),[],type);
    const activate=(id,on)=>s.call('GameObject','SetActive',obj(id),[+on]);
    const get=c=>s.call('UI.Selectable','get_targetGraphic',c,[]);
    const set=(c,p)=>s.call('UI.Selectable','set_targetGraphic',c,[p]);
    activate(1,false);
    const first=add(1,'UI.Button'),picture=add(1,'UI.Image');
    assert.equal(get(first),null);
    activate(1,true);
    assert.equal(get(first),picture);
    set(first,null);
    activate(1,false);activate(1,true);
    assert.equal(get(first),null);
    activate(2,false);
    const second=add(2,'UI.Button');
    add(2,'UI.Image');
    set(second,picture);
    activate(2,true);
    assert.equal(get(second),picture);
    const third=add(3,'UI.Button');
    add(3,'UI.Image');
    activate(3,false);activate(3,true);
    assert.equal(get(third),null);
    const active=add(4,'UI.Image');
    assert.equal(get(add(4,'UI.Button')),active);
});
