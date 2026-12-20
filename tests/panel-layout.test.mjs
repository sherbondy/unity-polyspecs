import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function panel(children=[],extra={}){
    const root={name:'Surface',rect:[0,0,360,200],children:[
        {name:'Shelf',rect:[20,20,120,60],children,...extra}
    ]};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},reticle:'dot'},aspect:1.8,ortho:1,valueContracts:true,
        nodes:[{id:1,name:'Board',document:{enabled:true,layout:{width:360,height:200,root}}}]},[]);
    const panel=s.map[1].document.root,shelf=panel.children[0];
    const call=(t,m,x,...args)=>s.call(api+t,m,x,args);
    const set=(e,k,value)=>call('IStyle','set_'+k,e.style,value);
    const get=(e,k)=>call('IStyle','get_'+k,e.style);
    const resolved=(e,k)=>call('IResolvedStyle','get_'+k,e.resolved);
    const child=()=>{
        const e=call('VisualElement','.ctor',null);
        call('VisualElement','Add',shelf,e);
        return e;
    };
    const tick=()=>s.tick(1/60);
    const pick=(x,y)=>call('IPanel','Pick',panel.panel,{x,y});
    tick();return {s,panel,shelf,child,set,get,resolved,pick,call,tick};
}

test('Overflow clips descendants at padding or content bounds and restores picking when released',()=>{
    const {shelf,set,get,pick,tick,resolved}=panel([{name:'Wide',rect:[-10,0,200,60]}]);
    const wide=shelf.children[0];
    assert.equal(pick(151,30)?.name,'Wide');
    set(shelf,'paddingLeft',13);set(shelf,'paddingTop',4);set(shelf,'paddingRight',9);set(shelf,'paddingBottom',7);
    set(shelf,'overflow',1);tick();
    assert.equal(resolved(shelf,'overflow'),1);
    assert.equal(get(shelf,'overflow').value,1);
    assert.equal(pick(151,30)?.name,'Surface');
    assert.equal(pick(24,30)?.name,'Wide');
    set(shelf,'unityOverflowClipBox',1);tick();
    assert.deepEqual(Array.from(shelf.node.ui.mask.padding),[13,7,9,4]);
    assert.equal(pick(24,30)?.name,'Shelf');
    assert.equal(pick(33,30)?.name,'Wide');
    assert.equal(pick(131,30)?.name,'Shelf');
    assert.equal(pick(55,73)?.name,'Shelf');
    assert.equal(pick(55,23)?.name,'Shelf');
    assert.equal(wide.node.clipAncestor,shelf.node);
    set(shelf,'overflow',0);tick();
    assert.equal(pick(151,30)?.name,'Wide');
    assert.equal(shelf.node.ui.mask.component.$enabled,false);
    assert.ok(!wide.node.clipAncestor);
});

test('A nine-slice background keeps texel borders, collapses the middle on a small element and releases the mesh',()=>{
    const {shelf,set,call,tick}=panel();
    const texture={$type:'Texture2D',$asset:true,id:'paper',width:64,height:32};
    const graphic=call('StyleBackground','op_Implicit',null,texture);
    set(shelf,'backgroundImage',graphic);
    for(const [k,v] of Object.entries({Top:4,Left:8,Bottom:6,Right:12,Scale:1.5}))set(shelf,'unitySlice'+k,v);
    tick();
    const part=shelf.node.parts[0],b=part.picture;
    assert.equal(part.texture,'paper');
    assert.equal(b.stride,8);
    assert.equal(b.vertices.length,16*8);
    assert.equal(b.indices.length,9*6);
    const sample=i=>[0,1,6,7].map(j=>b.vertices[i*8+j]);
    assert.deepEqual(sample(5),[-48,-21,8/64,6/32]);
    assert.deepEqual(sample(10),[42,24,52/64,28/32]);
    set(shelf,'width',10);set(shelf,'height',10);tick();
    const small=part.picture;
    assert.notEqual(small,b);
    assert.equal(small.indices.length,4*6);
    assert.ok(small.vertices.every(Number.isFinite));
    set(shelf,'unitySliceScale',0);tick();
    assert.ok(!part.picture);
    assert.equal(shelf.node.ui.painted,false);
    set(shelf,'unitySliceScale',1);tick();
    assert.ok(part.picture);
    set(shelf,'backgroundImage',call('StyleBackground','op_Implicit',null,null));tick();
    assert.ok(!part.picture);
    assert.equal(part.texture,undefined);
});

test('Flex distributes remaining width after max and min freezes for growth and shrink',()=>{
    const {shelf,child,set,tick,resolved}=panel([],{direction:2});
    const fields=[child(),child(),child()];
    for(const e of fields){
        set(e,'flexBasis',20);set(e,'flexGrow',1);set(e,'flexShrink',1);
    }
    set(fields[0],'maxWidth',24);set(fields[1],'minWidth',18);
    tick();
    const widths=()=>fields.map(x=>resolved(x,'width'));
    assert.deepEqual(widths(),[24,48,48]);
    set(shelf,'width',48);tick();
    assert.deepEqual(widths(),[15,18,15]);
    set(fields[1],'minWidth',{$style:true,keyword:1});tick();
    assert.deepEqual(widths(),[16,16,16]);
    set(fields[1],'minWidth',{value:50,unit:1});tick();
    assert.deepEqual(widths(),[12,24,12]);
    assert.equal(resolved(fields[1],'minWidth').value,24);
});

test('an initially hidden menu inherits visibility, keeps geometry and overrides only explicit descendants',()=>{
    const {shelf,call,pick,tick,resolved,set}=panel([
        {name:'Close',type:'UIElements.Button',rect:[0,0,35,24],focusable:true},
        {name:'Always',type:'UIElements.Button',rect:[42,0,32,24],visibility:0},
        {name:'Never',type:'UIElements.Button',rect:[85,0,32,24],visibility:1}
    ],{visibility:1});
    const [close,always,never]=shelf.children;
    const shown=e=>call('VisualElement','get_visible',e);
    const show=(e,on)=>call('VisualElement','set_visible',e,on);
    assert.equal(shown(close),0);
    assert.equal(close.bounds.width,35);
    assert.equal(close.node.visible,false);
    assert.equal(pick(25,24).name,'Surface');
    assert.equal(pick(64,24),always);
    assert.equal(pick(105,24).name,'Surface');
    assert.equal(resolved(close,'visibility'),1);
    show(shelf,true);
    assert.equal(shown(close),1);
    tick();
    assert.equal(pick(25,24),close);
    assert.equal(close.node.visible,true);
    assert.equal(shown(never),0);
    assert.equal(pick(105,24),shelf);
    show(close,true);
    show(shelf,false);
    tick();assert.equal(pick(25,24),close);
    set(shelf,'display',1);
    tick();assert.equal(pick(25,24).name,'Surface');
    set(shelf,'display',0);
    tick();assert.equal(pick(25,24),close);
});

test('a displayed button follows its new parent and loses focus when inherited visibility changes',()=>{
    const {shelf,panel:root,call,pick,tick}=panel([
        {name:'Mode',type:'UIElements.Button',rect:[5,5,45,24],tabIndex:0,focusable:true}
    ]);
    const button=shelf.children[0];
    const show=(e,on)=>call('VisualElement','set_visible',e,on);
    call('VisualElement','Focus',button);
    assert.equal(button.panel.focus?.focusedElement,button);
    show(shelf,false);tick();
    assert.equal(button.panel.focus?.focusedElement,null);
    call('VisualElement','Focus',button);
    assert.equal(button.panel.focus?.focusedElement,null);
    call('VisualElement','Add',root,button);
    tick();
    assert.equal(call('VisualElement','get_visible',button),1);
    assert.equal(button.node.visible,true);
    assert.equal(pick(button.bounds.x+5,button.bounds.y+5),button);
});

test('A template with an empty measured rect resolves percentage anchors per instance and resizes its picking area',()=>{
    const pct=value=>({unit:1,value});
    const anchored=(name,edges)=>({type:api+'Button',name,rect:[0,0,0,0],position:1,
        anchors:{width:pct(40),height:pct(50),...edges}});
    const {shelf,set,pick,tick}=panel([
        anchored('start',{left:pct(10),top:pct(25)}),
        anchored('end',{right:pct(5),bottom:pct(10)})]);
    const [a,b]=shelf.children;
    assert.deepEqual({...a.bounds},{x:32,y:35,width:48,height:30});
    assert.deepEqual({...b.bounds},{x:86,y:44,width:48,height:30});
    assert.equal(pick(90,60)?.name,'end');
    set(shelf,'width',200);set(shelf,'height',100);tick();
    assert.deepEqual({...a.bounds},{x:40,y:45,width:80,height:50});
    assert.deepEqual({...b.bounds},{x:130,y:60,width:80,height:50});
    assert.equal(pick(90,60)?.name,'start');
    set(b,'width',30);set(a,'left',2);tick();
    assert.equal(b.bounds.x,180);assert.equal(a.bounds.x,22);
    assert.equal(pick(190,67)?.name,'end');
});

test('Relative positioning adjusts the measured flex position just once',()=>{
    const {shelf,set,tick,pick}=panel([{name:'Over',position:0,rect:[22,26,30,14],relativeOffset:[10,6]}],
        {padding:[5,0,15,0]});
    const item=shelf.children[0];
    set(item,'left',{unit:1,value:10});set(item,'top',{unit:1,value:10});tick();
    assert.equal(item.bounds.x,42);assert.equal(item.bounds.y,46);
    set(item,'left',-3);set(item,'top',18);tick();
    assert.equal(item.bounds.x,29);assert.equal(item.bounds.y,58);
    assert.equal(pick(39,63)?.name,'Over');
    set(item,'position',1);tick();
    assert.equal(item.bounds.x,17);assert.equal(item.bounds.y,38);
});
