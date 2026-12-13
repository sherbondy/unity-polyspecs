import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),sorting=[[313,'Behind',-1],[0,'Default',0],[77,'Actor',1]];
const scene=nodes=>polyScene({v:1,sorting,camera:1,nodes:[
    {id:1,camera:true,p:[0,0,-10],projection:{sortMode:3,sortAxis:[0,1,0],ortho:true}},
    ...nodes.map(raw=>({kind:'SpriteRenderer',parts:[],...raw}))
]},[]);
function order(s){
    s.sorting.update();
    return [...s.visible].filter(n=>n.drawOrder!==undefined&&n.visible).sort((a,b)=>a.drawOrder-b.drawOrder).map(n=>n.id);
}
test('Sorting groups use root Y, keep children contiguous, and route the outer layer to Light2D',()=>{
    const s=scene([
        {id:2,kind:null,p:[0,1,0],sortingGroup:{layer:1}},
        {id:3,parent:2,p:[0,-10,0],order:-1},
        {id:4,parent:2,p:[0,10,0],order:1},
        {id:5,sortLayer:1,p:[0,0,0]},
        {id:6,kind:null,parent:2,sortingGroup:{layer:-1}},
        {id:7,parent:6,order:300},
        {id:8,order:1}
    ]);
    assert.deepEqual(order(s),[8,7,3,4,5]);
    assert.equal(s.map[7].lightLayer,1);
    s.map[2].p.y=-1;
    assert.deepEqual(order(s),[8,5,7,3,4]);
    const g=s.component(s.map[6],'Rendering.SortingGroup');
    s.call(g.$type,'set_sortAtRoot',g,[1]);
    assert.deepEqual(order(s),[7,8,5,3,4]);
    assert.equal(s.map[7].lightLayer,-1);
    s.call('Behaviour','set_enabled',s.map[2].group,[0]);
    assert.deepEqual(order(s),[7,3,4,8,5]);
    s.map[2].group.$enabled=true;
    s.call(g.$type,'set_sortingLayerName',g,['Actor']);
    s.call(g.$type,'set_sortingOrder',g,[2]);
    assert.deepEqual(order(s),[8,5,3,4,7]);
    assert.equal(s.call(g.$type,'get_sortingLayerID',g,[]),77);
});
test('Pivot, center, flip, sorting layers, orthographic, perspective and custom axis are live',()=>{
    const s=scene([{id:2,p:[2,0,0],bounds:{center:[0,2,0],size:[1,4,0]}},{id:3,p:[1,1,1]}]);
    const cam=s.component(s.map[1],'Camera'),r=s.component(s.map[2],'SpriteRenderer');
    assert.deepEqual(order(s),[2,3]);
    s.map[2].flipY=true;
    assert.deepEqual(order(s),[3,2]);
    s.map[2].flipY=false;
    s.call('SpriteRenderer','set_spriteSortPoint',r,[1]);
    assert.deepEqual(order(s),[3,2]);
    s.call('Camera','set_transparencySortAxis',cam,[M.v(1,0,0)]);
    assert.deepEqual(order(s),[2,3]);
    s.call('Camera','set_transparencySortMode',cam,[2]);
    assert.deepEqual(order(s),[3,2]);
    s.map[2].p.x=10;s.call('Camera','set_transparencySortMode',cam,[1]);
    assert.deepEqual(order(s),[2,3]);
    s.call('Renderer','set_sortingLayerID',r,[77]);
    assert.deepEqual(order(s),[3,2]);
    assert.equal(s.call('Renderer','get_sortingLayerName',r,[]),'Actor');
    const layers=s.call('SortingLayer','get_layers',null,[]);
    assert.equal(s.call('SortingLayer','get_value',layers[0],[]),-1);
    assert.equal(s.call('SortingLayer','NameToID',null,['Actor']),77);
    assert.equal(s.call('SortingLayer','IsValid',null,[88]),0);
});
