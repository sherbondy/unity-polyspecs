import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function setup(){
    const quad=(id,parent=0)=>({id,parent,name:'Box '+id,ui:{canvas:!parent},rect:[-50,-50,100,100]});
    const types={$canvasElements:{Item:{Rebuild:0,LayoutComplete:1,GraphicUpdateComplete:2,get_transform:3,IsDestroyed:4}}};
    const s=polyScene({v:1,graphicMeshes:true,mutableMeshes:[],canvasApi:true,ui:true,
        layout:true,nodes:[quad(1),quad(2,1),quad(3,2)],types},[]);
    const rows=[];
    const make=id=>({id,$type:'Item',owner:s.map[id]?.components.Transform});
    const call=(name,...args)=>s.call('UI.CanvasUpdateRegistry',name,null,args);
    const api=(name,x,...args)=>s.call('UI.ICanvasElement',name,x,args);
    const layout=x=>call('TryRegisterCanvasElementForLayoutRebuild',x);
    const graphic=x=>call('TryRegisterCanvasElementForGraphicRebuild',x);
    const submit=()=>s.call('Canvas','ForceUpdateCanvases',null,[]);
    s.run=(slot,[x,step])=>{
        if(slot===4)return +!!x.expired;
        if(slot===3)return x.owner;
        const phase=call('IsRebuildingLayout')?'L':call('IsRebuildingGraphics')?'G':'-';
        rows.push(x.id+phase+(slot===0?step:slot===1?'l':'g'));
        if(!slot)x.work?.(step);
    };
    return {s,rows,make,call,layout,graphic,submit,api};
}
test('Plain managed canvas elements use interface slots, transform depth and both phase queues',()=>{
    const {make,rows,layout,graphic,submit,api}=setup();
    const a=make(1),b=make(3);
    assert.equal(api('get_transform',a),a.owner);
    assert.equal(api('IsDestroyed',a),0);
    api('Rebuild',b,2);api('LayoutComplete',a);api('GraphicUpdateComplete',a);
    assert.equal(layout(b),1);assert.equal(layout(a),1);assert.equal(layout(b),0);
    assert.equal(graphic(b),1);assert.equal(graphic(a),1);assert.equal(graphic(a),0);
    submit();submit();
    assert.deepEqual(rows,['3-2','1-l','1-g','1L0','3L0','1L1','3L1','1L2','3L2','1Ll','3Ll',
        '3G3','1G3','3G4','1G4','3Gg','1Gg']);
});
test('Cleanup completes expired items once and distinguishes disable from removal',()=>{
    const {make,rows,call,layout,graphic,submit}=setup();
    const a=make(1),b=make(2);
    layout(a);graphic(a);a.expired=true;submit();
    call('UnRegisterCanvasElementForRebuild',b);
    layout(b);graphic(b);call('DisableCanvasElementForRebuild',b);
    assert.equal(layout(b),0);assert.equal(graphic(b),0);
    submit();
    assert.deepEqual(rows,['1-l','1-g','2-l','2-g','2-l','2-g','2G3','2G4','2Gg']);
    assert.equal(layout(b),1);assert.equal(graphic(b),1);
});
test('A layout callback can append work to this pass. A graphic callback can schedule the next layout',()=>{
    const {make,rows,layout,graphic,submit}=setup();
    const a=make(1),b=make(2);
    a.work=step=>{
        if(step===0){assert.equal(layout(b),1);assert.equal(layout(a),0)}
        if(step===3){assert.equal(graphic(b),0);assert.equal(layout(b),1)}
    };
    layout(a);graphic(a);submit();submit();
    assert.deepEqual(rows,['1L0','2L0','1L1','2L1','1L2','2L2','1Ll','2Ll','1G3','1G4','1Gg','2L0','2L1','2L2','2Ll']);
});
test('Rebuild exceptions respect the engine callback boundary and do not cancel the next element',()=>{
    const {s,make,rows,graphic,submit,api}=setup();
    const bad=make(1),ok=make(2),faults=[];
    bad.work=step=>{if(step===3)throw s.exception('renderer failed','System.InvalidOperationException')};
    s.adapter.unhandled=meta=>faults.push(meta.phase);
    assert.throws(()=>api('Rebuild',bad,3),/renderer failed/);
    graphic(bad);graphic(ok);submit();
    assert.deepEqual(faults,['Rebuild']);
    assert.deepEqual(rows,['1-3','1G3','2G3','1G4','2G4','1Gg','2Gg']);
});
test('Layout pending follows the current controller and does not enqueue a new request',()=>{
    const {s,submit}=setup();
    const root=s.map[2],child=s.map[3];
    const layout=(op,n)=>s.call('UI.LayoutRebuilder',op,null,[n?.components.Transform]);
    const ask=n=>layout('IsLayoutRebuildPending',n);
    assert.equal(ask(null),0);assert.equal(ask(root),0);
    s.call('GameObject','AddComponent',root.components.GameObject,[],'UI.HorizontalLayoutGroup');
    submit();
    assert.equal(ask(root),0);assert.equal(ask(child),0);
    layout('MarkLayoutForRebuild',child);
    assert.equal(ask(root),1);assert.equal(ask(child),1);
    layout('ForceRebuildLayoutImmediate',root);
    assert.equal(ask(root),1);
    submit(); assert.equal(ask(root),0);assert.equal(ask(child),0);
});
