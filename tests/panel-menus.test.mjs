import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();

function setup(types={}){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelMenus:true,types,
        panelPointers:true,panelNavigation:true,styleSheets:true,xr:{hands:true},toolkit:{styleVersion:67,graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[]}}}}]},table);
    const root=s.map[1].document.panel.root;
    const call=(kind,key,x,...args)=>s.call(api+kind,key,x,args);
    const ve=(x,key,...args)=>call('VisualElement',key,x,...args);
    const tick=()=>s.tick(1/60);
    const apiMenu=s.toolkit.menuHost;
    const host=(name,e,...args)=>apiMenu(name,e,args);
    function make(parent,kind='VisualElement',name=null,style={}){
        const e=call(kind,'.ctor',null);
        if(name)ve(e,'AddToClassList',name);
        Object.assign(e.style,style);
        if(parent)ve(parent,'Add',e);
        return e;
    }
    tick();
    return {s,root,make,ve,host,tick,table,call};
}

test('Floating dynamic subtrees measure descendants before resolving stretch and max bounds',()=>{
    const {root,make,tick,host,ve}=setup();
    const popup=make(root,'VisualElement',null,{position:1,left:28,top:45,paddingLeft:3,paddingRight:4});
    const row=make(popup,'VisualElement',null,{flexDirection:2,columnGap:5});
    make(row,'VisualElement',null,{width:12,height:15});
    const text=make(row,'VisualElement',null,{width:68,height:21});
    make(popup,'VisualElement',null,{height:11,minWidth:54});
    const outside=make(popup,'VisualElement',null,{position:1,width:200,height:200});
    assert.ok(Number.isNaN(host('get_layoutSize',popup).x));
    tick();
    assert.deepEqual({...popup.bounds},{x:28,y:45,width:92,height:32});
    assert.deepEqual({...text.bounds},{x:48,y:45,width:68,height:21});
    assert.equal(outside.bounds.width,200);
    ve(text,'RemoveFromHierarchy');
    tick();
    assert.equal(popup.bounds.width,61);
    assert.equal(popup.bounds.height,26);
});

test('Runtime menu parts use inherited theme state below inline styles and size to text',()=>{
    const {root,make,tick,host}=setup();
    const key='unity-base-dropdown',part=key+'__';
    root.panel.defaults={$menu:{[part+'item']:{minHeight:32,':hover':{backgroundColor:[1,0,0,1]}}}};
    const backdrop=make(root,'VisualElement',key,{width:480,height:300});
    const box=make(backdrop,'VisualElement',part+'container-outer',{left:12,top:54});
    const item=make(box,'VisualElement',part+'item');
    const content=make(item,'VisualElement',part+'item-content');
    const icon=make(content,'VisualElement',part+'checkmark');
    const label=make(content,'Label',part+'label');
    label.text='Move';
    tick();
    const width=box.bounds.width;
    assert.ok(width>24&&width<480);
    assert.equal(box.bounds.x,12);
    assert.equal(box.bounds.y,54);
    assert.ok(label.bounds.height>0);
    assert.equal(item.bounds.height,32);
    host('set_pseudoStates',item,10);
    tick();
    assert.equal(host('get_pseudoStates',item)&10,10);
    assert.equal(item.style.backgroundColor.r,1);
    assert.equal(icon.style.backgroundColor.b,1);
    item.style.backgroundColor=M.color(0,0,1,1);
    label.text='Move selection';
    host('set_pseudoStates',item,0);
    tick();
    assert.equal(item.style.backgroundColor.r,0);
    assert.equal(icon.style.backgroundColor,undefined);
    assert.ok(box.bounds.width>width);
});

test('Runtime panels expose the menu manager supplied by the panel owner',()=>{
    const {s,root,make,host,call}=setup();
    const e=make(root,'Button'),panel=host('get_elementPanel',e);
    assert.equal(host('GetRoot',e),root);
    assert.equal(call('IPanel','get_contextualMenuManager',panel),null);
    const manager=panel.contextualMenuManager={};
    assert.equal(call('IPanel','get_contextualMenuManager',panel),manager);
    assert.equal(host('get_contextualMenuManager',panel),manager);
    assert.ok(s.toolkit.input);
});

test('A managed context event reaches the explicit target and runs PostDispatch once',()=>{
    const kind=api+'ContextualMenuPopulateEvent';
    const {s,root,make,table,tick}=setup({$eventEnd:{[kind]:0}});
    const input=s.toolkit.input,menu=s.toolkit.menuHost;
    const e=make(root,'Button',null,{width:100,height:32});
    tick();
    const calls=[];
    table.push((_,[evt,panel])=>calls.push([evt.target,panel,evt.mousePosition.x,evt.dispatch]));
    const ev=menu('GetPooled',null,[null],kind);
    menu('set_elementTarget',ev,[e]);
    menu('set_mousePosition',ev,[M.v2(400,200)]);
    menu('Acquire',ev,[]);
    input.send(e,ev);
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],e);
    assert.equal(calls[0][1],e.panel);
    assert.deepEqual(calls[0].slice(2),[400,false]);
    input.call('EventBase','Dispose',ev,[]);
    assert.ok(!ev.released);
    input.call('EventBase','Dispose',ev,[]);
    assert.ok(ev.released);
    assert.ok(!menu('GetPooled',null,[null],kind).target);
});

test('Pointer move transitions distinguish the changed button from others still down',()=>{
    const {host}=setup();
    for(const [button,mask,down,up] of [[-1,2,0,0],[0,2,0,1],[1,2,1,0],[2,3,0,1]]){
        const event={button,pressedButtons:mask};
        assert.equal(host('get_isPointerDown',event),down);
        assert.equal(host('get_isPointerUp',event),up);
    }
});
