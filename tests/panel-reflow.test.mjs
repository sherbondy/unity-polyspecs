import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(root,flags={},adapter={},program=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        ui:true,styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        aspect:1.5,ortho:1,valueContracts:true,...flags,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root}}}]},program,adapter);
    const panel=s.map[1].document.root;
    const set=(e,k,value)=>s.call(api+'IStyle','set_'+k,e.style,[value]);
    const get=(e,k)=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();return {s,panel,set,get,tick};
}
const box=e=>[e.local.x,e.local.y,e.local.width,e.local.height];

test('Layout preview uses the captured control hierarchy without loading user C#',()=>{
    const root={rect:[0,0,360,240],children:[{type:'Demo.Score',name:'Counter',rect:[10,18,112,32],
        factory:{type:api+'Button',ctor:0},children:[{generated:true,type:api+'Label',text:'Title'}]}]};
    let count=0;
    const {panel}=view(root,{}, {layoutOnly:true},[()=>{count++}]);
    assert.equal(count,0);
    assert.equal(panel.children[0].kind,'Button');
    assert.equal(panel.children[0].children[0].text,'Title');
    assert.throws(()=>view(root,{}, {},[()=>{count++}]),/did not initialize its base control/);
    assert.equal(count,1);
});

test('Revealing a sibling remeasures the auto column, preserving border, gaps and grow',()=>{
    const root={rect:[0,0,360,240],children:[{rect:[0,0,320,100],auto:0,direction:2,
        padding:[8,4,8,4],borderLeftWidth:2,borderRightWidth:2,alignItems:2,columnGap:8,
        children:[{rect:[10,20,64,60],auto:0},{rect:[82,20,140,60],auto:0,grow:1},
            {rect:[230,20,80,60],auto:2,rowGap:2,alignItems:2,children:[
                {rect:[4,0,72,16],auto:0,display:1},{rect:[0,0,80,60],auto:0}
            ]}]}]};
    const {panel,tick,set,get}=view(root),row=panel.children[0];
    const [,info,stack]=row.children,[badge,button]=stack.children;
    set(row,'width',340);set(badge,'display',0);set(button,'height',50);tick();
    assert.deepEqual(box(info),[82,20,160,60]);
    assert.deepEqual(box(stack),[250,16,80,68]);
    assert.deepEqual(box(badge),[4,0,72,16]);
    assert.deepEqual(box(button),[0,18,80,50]);
    set(stack,'rowGap',6);tick();
    assert.equal(get(stack,'rowGap'),6);
    assert.deepEqual(box(button),[0,22,80,50]);
    set(badge,'display',1);tick();
    assert.deepEqual(box(button),[0,0,80,50]);
    assert.deepEqual(box(stack),[250,25,80,50]);
});

test('A wrapping row reserves gaps on both axes before distributing free space',()=>{
    const row={rect:[0,0,170,110],auto:0,direction:2,wrap:1,alignItems:1,
        children:Array.from({length:5},()=>({rect:[0,0,52,25],auto:0,grow:1}))};
    const {panel,set,tick,get}=view({rect:[0,0,360,240],children:[row]});
    const e=panel.children[0];
    set(e,'columnGap',10);set(e,'rowGap',5);tick();
    assert.equal(get(e,'columnGap'),10);
    assert.deepEqual(box(e.children[0]),[0,0,80,25]);
    assert.deepEqual(box(e.children[3]),[90,30,80,25]);
    assert.deepEqual(box(e.children[4]),[0,60,170,25]);
    set(e,'flexDirection',3);tick();
    assert.deepEqual(box(e.children[0]),[90,0,80,25]);
});

test('Overlay scroll rails preserve the viewport and use their authored inset',()=>{
    const rail={start:20,end:12,breadth:6,offset:8};
    const {panel}=view({rect:[0,0,360,240],children:[
        {type:api+'ScrollView',rect:[0,0,300,200],scroll:{overlays:[null,rail]},
            children:[{rect:[0,0,295,350]}]}
    ]},{scroll:true,scrollers:true});
    const {bars,viewport}=panel.children[0].scrolling;
    assert.deepEqual(box(viewport),[0,0,300,200]);
    assert.deepEqual(box(bars[1]),[286,20,6,168]);
    assert.equal(bars[1].high,150);
    assert.equal(bars[0].node?.on??false,false);
});
