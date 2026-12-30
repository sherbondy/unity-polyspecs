import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function open(){
    const assets=[{name:'Menu',type:api+'StyleSheet',fields:{
        declarations:[{width:205,backgroundColor:[1,.5,.5,1],opacity:.75},{width:155,opacity:.25}],
        rules:[{index:0,specificity:11,parts:[[0,'.card']]},{index:1,specificity:21,parts:[[0,'.card','.hot']]}]
    }}];
    const card={name:'Item',type:api+'VisualElement',classes:['card'],rect:[0,0,142,38],inline:['width','opacity'],
        opacity:.42,styleBase:{opacity:.42},withoutInline:{rect:[0,0,80,38],styleBase:{opacity:1}}};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,styleSheets:true,assets,
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],sheets:[{$asset:0}],children:[card,{...card,name:'Other'}]}}}}]},[],{});
    const [item,other]=s.map[1].document.panel.root.children;
    const style=item.style;
    const invoke=(name,...args)=>s.call(api+'IStyle',name,style,args);
    const read=(name,e=item)=>s.call(api+'IResolvedStyle','get_'+name,e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();
    return {s,item,other,style,invoke,read,tick};
}

test('IStyle reads are independent of computed values, inherited colors and transition settings',()=>{
    const {style,item,invoke,read,tick}=open();
    assert.equal(invoke('get_opacity').keyword,1);
    assert.equal(invoke('get_opacity').value,0);
    assert.equal(invoke('get_backgroundColor').keyword,1);
    assert.equal(invoke('get_backgroundColor').value.a,0);
    assert.equal(read('backgroundColor').a,1);
    assert.equal(read('opacity'),.42);
    invoke('set_opacity',.5);
    invoke('set_transitionDuration',[{value:.25,unit:0}]);
    assert.equal(invoke('get_transitionDuration').value.length,1);
    assert.equal(invoke('get_opacity').value,.5);
    invoke('Clear',0);
    tick();
    assert.equal(item.style,style);
    assert.equal(invoke('get_opacity').keyword,1);
    assert.equal(read('opacity'),.75);
    assert.equal(invoke('get_transitionDuration').keyword,1);
    assert.equal(invoke('get_transitionDuration').value,null);
});

test('Clear removes inline paint immediately and retains measured geometry until a layout change',()=>{
    const {s,item,other,invoke,read,tick}=open();
    s.call(api+'VisualElement','AddToClassList',item,['hot']);
    invoke('set_width',183);invoke('set_opacity',.91);
    tick();
    assert.equal(read('opacity'),.91);assert.equal(read('width'),183);
    invoke('Clear',0);
    tick();
    assert.equal(read('opacity'),.25);assert.equal(read('width'),183);
    assert.equal(invoke('get_width').keyword,1);
    // A paint alone should not trigger measurement. The next layout
    // change in this panel resolves the previously measured box.
    s.call(api+'VisualElement','MarkDirtyRepaint',item,[]);
    tick();assert.equal(read('width'),183);
    s.call(api+'IStyle','set_paddingLeft',other.style,[14]);
    tick();assert.equal(read('width'),155);
    invoke('Clear',1);
    tick();
    assert.equal(read('opacity'),.25);assert.equal(read('width'),155);
    assert.equal(read('opacity',other),.42);assert.equal(read('width',other),142);
    s.call(api+'VisualElement','RemoveFromClassList',item,['hot']);
    invoke('set_width',221);invoke('Clear',1);invoke('Clear',0);
    tick();
    assert.equal(read('opacity'),.75);assert.equal(read('width'),205);
});

test('measured boxes clear on detachment and fresh style changes use the current sheet',()=>{
    const {s,item,other,invoke,read,tick}=open(),panel=item.panel,parent=item.parent;
    invoke('set_width',183);invoke('set_paddingLeft',17);invoke('set_borderTopWidth',3);
    tick();
    invoke('Clear',0);
    assert.equal(read('paddingLeft'),17);
    assert.equal(read('borderTopWidth'),3);
    assert.equal(read('width'),183);
    tick();
    assert.equal(panel.resetItems.size,1);
    s.call(api+'VisualElement','RemoveFromHierarchy',item,[]);
    assert.equal(panel.resetItems.size,0);
    assert.equal(item.panel,null);
    s.call(api+'VisualElement','Add',parent,[item]);
    tick();
    invoke('Clear',1);
    tick();
    assert.equal(read('width'),205);
    assert.equal(read('width',other),142);
    assert.equal(read('paddingLeft'),0);
    assert.equal(read('borderTopWidth'),0);
});
