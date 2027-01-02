import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();

function setup(children=[]){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelTabs:true,
        i64:true,panelNavigation:true,styleSheets:true,xr:{hands:true},toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children}}}}]},table);
    const root=s.map[1].document.panel.root;
    const call=(kind,key,x,...args)=>s.call(api+kind,key,x,args);
    const ve=(x,key,...args)=>call('VisualElement',key,x,...args);
    const create=(kind,...args)=>call(kind,'.ctor',null,...args);
    const tick=()=>s.tick(1/60);
    const fn=f=>({id:table.push((_,args)=>f(...args))-1});
    const add=(parent,child)=>{ve(parent,'Add',child);return child};
    const hit=(e,held)=>{
        const w=s.world(e.node),p=s.project(e.node,M.v(0,0),false);
        const dir=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(p,M.scale(dir,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(dir)]});
        tick();
    };
    const tabs=(e,key,...args)=>call('TabView',key,e,...args);
    const tab=(e,key,...args)=>call('Tab',key,e,...args);
    const group=(e,key,...args)=>call('ToggleButtonGroup',key,e,...args);
    tick();
    return {s,root,ve,create,call,fn,tick,add,hit,tabs,tab,group};
}

test('adding, selecting and reparenting a page moves the same header and leaves its logical children intact',()=>{
    const {root,ve,create,call,fn,tick,add,tabs,tab}=setup();
    const changes=[],moves=[];
    const view=add(root,create('TabView'));
    Object.assign(view.style,{width:380,height:230});
    tabs(view,'add_activeTabChanged',fn((before,after)=>changes.push([before?.name,after?.name])));
    tabs(view,'add_tabReordered',fn((from,to)=>moves.push([from,to])));
    const make=key=>{const t=create('Tab',key);t.name=key;return t};
    const a=make('Gear'),b=make('Potions'),c=make('Stats');
    const header=tab(a,'get_tabHeader'),item=add(a,create('Label','Knife'));
    assert.equal(header.parent,a);
    add(view,a);add(view,b);add(view,c);
    tick();
    assert.equal(tabs(view,'get_selectedTabIndex'),0);
    assert.deepEqual(changes,[[undefined,'Gear']]);
    assert.ok(header.parent===tabs(view,'get_contentViewport').children[0]);
    assert.ok(ve(a,'get_Item',0)===item);
    assert.equal(ve(view,'get_childCount'),3);
    assert.equal(call('VisualElement+Hierarchy','get_childCount',ve(view,'get_hierarchy')),2);
    assert.equal(ve(a,'get_childCount'),1);
    assert.equal(call('VisualElement+Hierarchy','get_childCount',ve(a,'get_hierarchy')),1);
    assert.ok(a.checkedState&&header.checkedState&&!b.checkedState);
    tabs(view,'set_selectedTabIndex',2);
    tabs(view,'set_selectedTabIndex',2);
    tabs(view,'set_selectedTabIndex',5);
    assert.equal(tabs(view,'GetTab',-1),null);
    assert.equal(tabs(view,'GetTabHeader',30),null);
    assert.throws(()=>tabs(view,'set_activeTab',null));
    assert.throws(()=>tabs(view,'set_activeTab',make('Elsewhere')));
    tabs(view,'ReorderTab',2,0);
    assert.equal(tabs(view,'get_selectedTabIndex'),2);
    tabs(view,'set_reorderable',true);
    tabs(view,'ReorderTab',2,0);
    assert.deepEqual(moves,[[2,0]]);
    assert.ok(tabs(view,'GetTab',0)===c&&ve(view,'get_Item',0)===c);
    assert.ok(tabs(view,'GetTabHeader',1)===header);
    assert.equal(tabs(view,'get_selectedTabIndex'),0);
    const other=add(root,create('TabView'));
    add(other,c);
    tick();
    assert.ok(tabs(other,'get_activeTab')===c&&tabs(view,'get_activeTab')===a);
    assert.deepEqual(changes,[[undefined,'Gear'],['Gear','Stats'],['Stats','Gear']]);
    ve(view,'Clear');
    assert.equal(tabs(view,'get_selectedTabIndex'),-1);
    assert.ok(header.parent===a);
    assert.ok(ve(a,'get_Item',0)===item);
});

test('tracked hand down selects a tab, respects a close veto and reports the previous index before closed',()=>{
    const {root,create,fn,tick,add,hit,tabs,tab}=setup();
    const view=add(root,create('TabView'));
    Object.assign(view.style,{width:400,height:170});
    const first=add(view,create('Tab','Map')),next=create('Tab','Gear');
    const order=[];
    let allow=false;
    tab(next,'add_selected',fn(()=>order.push('select')));
    tab(next,'set_closeable',true);
    add(view,next);
    tab(next,'add_closing',fn(()=>{order.push('request');return allow}));
    tab(next,'add_closed',fn(t=>order.push(t.parent?'attached':'closed')));
    tabs(view,'add_tabClosed',fn((t,i)=>order.push(t===next?i:-1)));
    tabs(view,'add_activeTabChanged',fn((_,t)=>order.push(tab(t,'get_label'))));
    tick();
    const head=tab(next,'get_tabHeader');
    assert.ok(head.bounds.width>0&&head.bounds.height>0);
    hit(head,false);hit(head,true);
    assert.deepEqual(order,['select','Gear']);
    hit(head,false);
    const close=head.children.find(p=>p.classes.has('unity-tab__close-button'));
    hit(close,false);hit(close,true);hit(close,false);
    assert.deepEqual(order,['select','Gear','request']);
    assert.ok(tabs(view,'get_activeTab')===next);
    allow=true;
    hit(close,true);
    assert.deepEqual(order,['select','Gear','request','request','Map',1,'closed']);
    assert.ok(tabs(view,'get_activeTab')===first);
});

test('authored page controls restore the selected page, captions, button bits and public parents',()=>{
    const {root,tabs,tab,group,ve,call}=setup([{type:api+'TabView',selectedTabIndex:1,reorderable:true,
        rect:[0,0,420,245],children:[{type:api+'Tab',label:'Log'},{type:api+'Tab',label:'Skills',closeable:true,children:[
            {type:api+'ToggleButtonGroup',label:'Filters',options:[true,false,true],multiple:true,allowEmpty:true,
                rect:[0,0,360,40],children:['Water','Earth','Fire'].map(text=>({type:api+'Button',text}))}
        ]}]}]);
    const v=root.children[0],t=tabs(v,'get_activeTab'),g=ve(t,'get_Item',0);
    assert.equal(tab(t,'get_label'),'Skills');
    assert.equal(tab(t,'get_closeable'),1);
    assert.equal(tabs(v,'get_reorderable'),1);
    assert.equal(call('BaseField`1','get_label',g),'Filters');
    assert.equal(group(g,'get_isMultipleSelection'),1);
    assert.equal(group(g,'get_allowEmptySelection'),1);
    assert.equal(ve(g,'get_childCount'),3);
    assert.deepEqual(Array.from(ve(g,'Children'),c=>c.checkedState),[true,false,true]);
    assert.equal(call('BaseField`1','get_value',g).m_Data,5);
    assert.ok(ve(g,'get_contentContainer')===group(g,'GetButton',0).parent);
});

test('group clicks, navigation, silent writes and removal keep selection across both 32-bit words',()=>{
    const {s,root,ve,create,call,fn,tick,add,group,hit}=setup();
    const g=add(root,create('ToggleButtonGroup','Loadout'));
    Object.assign(g.style,{width:440,height:44});
    const value=()=>call('BaseField`1','get_value',g);
    const active=()=>Array.from(ve(g,'Children'),(b,i)=>b.checkedState?i:-1).filter(i=>i>=0);
    const changes=[],clicks=[];
    const onChanged=fn(evt=>changes.push([evt.previousValue.m_Data,evt.newValue.m_Data,evt.newValue.m_Length]));
    s.call(api+'INotifyValueChangedExtensions','RegisterValueChangedCallback',null,[g,onChanged],api+'ToggleButtonGroupState');
    const addButton=i=>add(g,create('Button',fn(()=>clicks.push(i))));
    const a=addButton(0),b=addButton(1),c=addButton(2);
    tick();
    assert.equal(value().m_Length,64);
    assert.deepEqual(active(),[0]);
    assert.deepEqual(changes,[[0,1,64]]);
    assert.ok(a.classes.has('unity-button-group__button--left')&&b.classes.has('unity-button-group__button--mid')&&c.classes.has('unity-button-group__button--right'));
    hit(b,false);hit(b,true);hit(b,false);
    assert.deepEqual(active(),[1]);
    assert.deepEqual(clicks,[1]);
    group(g,'set_isMultipleSelection',true);
    const submit=e=>s.toolkit.input.emit(e,'NavigationSubmit',{},true);
    submit(c);submit(b);submit(c);
    assert.deepEqual(active(),[2]);
    assert.deepEqual(clicks,[1,2,1,2]);
    assert.deepEqual(changes,[[0,1,64],[1,2,64],[2,6,64],[6,4,64]]);
    group(g,'set_allowEmptySelection',true);
    submit(c);
    assert.deepEqual(active(),[]);
    group(g,'set_allowEmptySelection',false);
    assert.deepEqual(active(),[0]);
    const old=changes.length;
    for(let i=3;i<64;i++)addButton(i);
    const mask=value();
    mask.m_Data=s.i64.make(0x80000000,0x80000001);
    group(g,'SetValueWithoutNotify',mask);
    assert.deepEqual(active(),[31,32,63]);
    assert.equal(changes.length,old);
    const copy=value();
    copy.m_Length=3;copy.m_Data=0;
    assert.equal(value().m_Length,64);
    assert.equal(s.i64.string(value().m_Data,true),'9223372043297226752');
    ve(g,'RemoveAt',31);
    assert.deepEqual(active(),[31,62]);
    assert.equal(value().m_Length,63);
    assert.equal(changes.length,old+1);
    group(g,'set_isMultipleSelection',false);
    assert.deepEqual(active(),[31]);
    ve(g,'RemoveAt',31);
    assert.deepEqual(active(),[0]);
    assert.equal(group(g,'GetButton',-1),null);
    assert.equal(group(g,'GetButton',62),null);
    assert.ok(group(g,'GetButton',0)===a);
});

test('direct manipulation of the grip reorders without selecting, and cancel releases capture',()=>{
    const {root,create,fn,tick,add,hit,tabs,tab,s}=setup();
    const v=add(root,create('TabView'));
    Object.assign(v.style,{width:400,height:170});
    tabs(v,'set_reorderable',true);
    const a=add(v,create('Tab','Map')),b=add(v,create('Tab','Gear')),c=add(v,create('Tab','Skills'));
    const changes=[];
    tabs(v,'add_tabReordered',fn((from,to)=>changes.push([from,to])));
    tick();
    const grip=tab(c,'get_tabHeader').children[0];
    const target=tab(a,'get_tabHeader').children[0];
    assert.ok(grip.classes.has('unity-tab__reorderable-handle'));
    hit(grip,false);hit(grip,true);hit(target,true);hit(target,false);
    assert.deepEqual(changes,[[2,0]]);
    assert.ok(tabs(v,'get_activeTab')===a&&tabs(v,'GetTab',0)===c);
    assert.equal(tabs(v,'get_selectedTabIndex'),1);
    s.toolkit.input.emit(grip,'PointerDown',{pointerId:6,button:0},true);
    assert.ok(s.toolkit.input.capture(6)===grip);
    s.toolkit.input.emit(grip,'PointerCancel',{pointerId:6,button:0},true);
    assert.equal(s.toolkit.input.capture(6),undefined);
    assert.equal(changes.length,1);
    assert.ok(tabs(v,'GetTab',2)===b);
});

test('logical parents, physical hierarchy and outer focus stay distinct across delegation and reparenting',()=>{
    const {root,ve,create,call,tick,add,group}=setup();
    const g=add(root,create('ToggleButtonGroup','Shapes'));
    const body=ve(g,'get_contentContainer');
    const a=add(g,create('Button'));
    tick();
    const physical=x=>call('VisualElement+Hierarchy','get_parent',ve(x,'get_hierarchy'));
    assert.ok(ve(a,'get_parent')===g);
    assert.ok(physical(a)===body);
    assert.ok(group(g,'GetButton',0)===a);
    body.userData='implementation';g.userData='field';
    assert.equal(ve(a,'FindAncestorUserData'),'field');
    ve(a,'Focus');
    const fc=ve(a,'get_focusController');
    assert.ok(fc.focusedElement===a);
    assert.ok(call('FocusController','get_focusedElement',fc)===g);
    ve(a,'RemoveFromHierarchy');
    assert.equal(fc.focusedElement,null);
    assert.ok(call('FocusController','get_focusedElement',fc)===g);
    assert.equal(ve(a,'get_parent'),null);
    add(body,a);
    assert.ok(ve(a,'get_parent')===body);
    assert.equal(ve(a,'FindAncestorUserData'),'implementation');
    ve(g,'Insert',0,a);
    assert.ok(ve(a,'get_parent')===g&&physical(a)===body);
    add(root,a);
    assert.ok(ve(a,'get_parent')===root&&physical(a)===root);
    // The Unity player keeps the composite captured on Focus, even
    // when the same button moves and is focused again without a Blur.
    const exposed=()=>call('FocusController','get_focusedElement',fc);
    assert.ok(exposed()===g);
    ve(a,'Focus');
    assert.ok(exposed()===g);
    ve(g,'RemoveFromHierarchy');
    assert.equal(exposed(),null);
    call('Focusable','Blur',a);
    assert.equal(exposed(),null);
    ve(a,'Focus');
    assert.ok(exposed()===a);
});
