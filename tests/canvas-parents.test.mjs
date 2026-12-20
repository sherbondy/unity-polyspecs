import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function canvasPair(kind='UI.Image'){
    const quad=i=>({id:i,name:'Canvas '+i,ui:{canvas:true},rect:[-50,-50,100,100]});
    const image={id:3,name:'Panel',parent:1,kind,visible:true,rect:[0,0,80,40],
        ui:{ray:true},parts:[{mesh:'quad',color:[1,1,1,1]}]};
    const s=polyScene({v:1,mathVersion:67,graphicMeshes:true,mutableMeshes:[],canvasApi:true,ui:true,
        layout:true,nodes:[quad(1),quad(2),image],types:{}},[]);
    return {s,node:s.map[3],ink:s.component(s.map[3],'UI.Graphic')};
}

test('Moving a drawable moves existing GraphicRegistry lists and raycast selection',()=>{
    const {s,node,ink}=canvasPair();
    const list=(i,ray=false)=>s.canvasUpdates.graphics(ray?'GetRaycastableGraphicsForCanvas':'GetGraphicsForCanvas',[s.map[i].components.Canvas]);
    const first=list(1),second=list(2),rays=list(1,true),newRays=list(2,true);
    assert.equal(first[0],ink);assert.equal(rays[0],ink);
    assert.equal(second.length,0);
    const parent=i=>s.call('Transform','SetParent',node.components.Transform,[s.map[i].components.Transform,0]);
    parent(2);
    assert.equal(first.length,0);assert.equal(rays.length,0);
    assert.equal(second[0],ink);assert.equal(newRays[0],ink);
    assert(node.ui.redraw&2);
    parent(1);
    assert.equal(first[0],ink);assert.equal(second.length,0);
});

test('an override calling the Graphic and MaskableGraphic base methods can inspect live lists during the move',()=>{
    const {s,node,ink}=canvasPair('UI.RawImage');
    const owner=s.map[1].components.Canvas,registry=s.canvasUpdates;
    const old=registry.graphics('GetGraphicsForCanvas',[owner]);
    const active=registry.graphics('GetRaycastableGraphicsForCanvas',[owner]);
    const calls=[];
    s.doc.types[ink.$type]={$SetLayoutDirty:10,$SetVerticesDirty:11,$SetMaterialDirty:12};
    s.run=(id,args)=>{assert.equal(args[0],ink);calls.push(id)};
    assert.equal(old[0],ink);
    s.call('UI.Graphic','OnBeforeTransformParentChanged',ink,[]);
    assert.equal(old.length,0);assert.equal(active.length,0);
    assert.equal(registry.graphics('GetGraphicsForCanvas',[owner]).length,0);
    s.call('UI.MaskableGraphic','OnTransformParentChanged',ink,[]);
    assert.equal(old[0],ink);assert.equal(active[0],ink);
    assert.deepEqual(calls,[10,11,12,12]);
    s.call('UI.Graphic','set_raycastTarget',ink,[0]);
    s.call('Transform','SetParent',node.components.Transform,[s.map[2].components.Transform,0]);
    assert.equal(old.length,0);assert.equal(active.length,0);
    assert.equal(registry.graphics('GetRaycastableGraphicsForCanvas',[s.map[2].components.Canvas]).length,0);
});
